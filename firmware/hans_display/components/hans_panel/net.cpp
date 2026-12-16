#include "net.h"

#include <esp_crt_bundle.h>
#include <esp_event.h>
#include <esp_heap_caps.h>
#include <esp_http_client.h>
#include <esp_netif.h>
#include <esp_wifi.h>
#include <fcntl.h>
#include <freertos/FreeRTOS.h>
#include <freertos/event_groups.h>
#include <lwip/netdb.h>
#include <lwip/sockets.h>

#include <algorithm>
#include <atomic>
#include <cstring>
#include <strings.h>
#include <memory>
#include <new>

#include "core.h"
#include "esphome/core/hal.h"

namespace hans {
namespace {
std::string imageServer, deviceServer;
constexpr size_t MAX_REPLY = 8 * 1024;
constexpr size_t MAX_IMAGE = 512 * 1024;  // ein Bild hat rund 20 KB

EventGroupHandle_t events;
constexpr int GOT_IP = 1;
std::atomic<bool> keepTrying{false};

void onWifi(void*, esp_event_base_t, int32_t id, void*) {
  if (id != WIFI_EVENT_STA_DISCONNECTED) return;
  xEventGroupClearBits(events, GOT_IP);
  if (keepTrying) esp_wifi_connect();
}
void onIp(void*, esp_event_base_t, int32_t, void*) { xEventGroupSetBits(events, GOT_IP); }

using Sink = std::function<bool(const uint8_t*, size_t)>;

struct Client {
  esp_http_client_handle_t h;
  uint32_t sleepS = core::SLEEP_MIN_S;  // aus der Kopfzeile x-hans-sleep

  Client(const std::string& url, esp_http_client_method_t method) {
    esp_http_client_config_t c = {};
    c.url = url.c_str();
    c.method = method;
    c.timeout_ms = 15000;
    c.crt_bundle_attach = esp_crt_bundle_attach;  // Zertifikat gegen die Mozilla-Liste prüfen
    c.disable_auto_redirect = true;               // der Schlüssel geht nur an diese Adresse
    c.max_authorization_retries = -1;             // 401 ist eine Antwort, kein Anlass für einen zweiten Versuch
    c.buffer_size = 2048;
    c.buffer_size_tx = 2560;  // die Download-Adresse steht in einer Zeile, core::safeUrl erlaubt 2000 Zeichen
    c.user_data = this;
    c.event_handler = [](esp_http_client_event_t* e) -> esp_err_t {
      if (e->event_id == HTTP_EVENT_ON_HEADER && !strcasecmp(e->header_key, "x-hans-sleep"))
        ((Client*)e->user_data)->sleepS = core::parseSleep(e->header_value);
      return ESP_OK;
    };
    h = esp_http_client_init(&c);
  }
  ~Client() { if (h) esp_http_client_cleanup(h); }

  // Sendet und liest die ganze Antwort. HTTP-Status oder -1.
  int run(const std::string& body, uint32_t deadlineMs, const Sink& sink) {
    constexpr size_t CHUNK = 4096;
    std::unique_ptr<uint8_t[]> buf(new (std::nothrow) uint8_t[CHUNK]);
    if (!h || !buf || esp_http_client_open(h, body.size()) != ESP_OK) return -1;
    if (!body.empty() && esp_http_client_write(h, body.data(), body.size()) != (int)body.size()) return -1;
    if (esp_http_client_fetch_headers(h) < 0) return -1;
    for (;;) {
      if ((int32_t)(esphome::millis() - deadlineMs) >= 0) return -1;
      int n = esp_http_client_read(h, (char*)buf.get(), CHUNK);
      if (n < 0) return -1;
      if (n == 0) break;
      if (!sink(buf.get(), n)) return -1;
    }
    return esp_http_client_is_complete_data_received(h) ? esp_http_client_get_status_code(h) : -1;
  }
};

bool tcpReachable(const std::string& server) {
  std::string host = server.substr(8);  // ohne "https://"
  addrinfo hints = {}, *res = nullptr;
  hints.ai_family = AF_INET;
  hints.ai_socktype = SOCK_STREAM;
  if (getaddrinfo(host.c_str(), "443", &hints, &res) != 0 || !res) return false;
  bool ok = false;
  int s = socket(res->ai_family, res->ai_socktype, 0);
  if (s >= 0) {
    fcntl(s, F_SETFL, fcntl(s, F_GETFL, 0) | O_NONBLOCK);
    if (connect(s, res->ai_addr, res->ai_addrlen) == 0) {
      ok = true;
    } else if (errno == EINPROGRESS) {
      fd_set w;
      FD_ZERO(&w);
      FD_SET(s, &w);
      timeval t = {5, 0};
      int err = 1;
      socklen_t n = sizeof err;
      ok = select(s + 1, nullptr, &w, nullptr, &t) == 1 && getsockopt(s, SOL_SOCKET, SO_ERROR, &err, &n) == 0 && err == 0;
    }
    close(s);
  }
  freeaddrinfo(res);
  return ok;
}
}  // namespace

void setServers(const char* image, const char* device) {
  imageServer = image;
  deviceServer = device;
}

bool startRadio() {
  static bool started = false;
  if (started) return true;
  if (!events) events = xEventGroupCreate();
  esp_err_t loop = esp_event_loop_create_default();
  if (!events || esp_netif_init() != ESP_OK || (loop != ESP_OK && loop != ESP_ERR_INVALID_STATE)) return false;
  esp_netif_t* netif = esp_netif_create_default_wifi_sta();
  std::string host = deviceName();
  std::replace(host.begin(), host.end(), ' ', '-');
  if (netif) esp_netif_set_hostname(netif, host.c_str());
  wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
  started = netif && esp_wifi_init(&cfg) == ESP_OK && esp_wifi_set_mode(WIFI_MODE_STA) == ESP_OK &&
            esp_wifi_start() == ESP_OK;
  return started;
}

bool connectWifi(const WifiCreds& c, uint32_t timeoutMs) {
  static bool listening = false;
  if (!startRadio()) return false;
  if (!listening) {
    listening = esp_event_handler_register(WIFI_EVENT, ESP_EVENT_ANY_ID, onWifi, nullptr) == ESP_OK &&
                esp_event_handler_register(IP_EVENT, IP_EVENT_STA_GOT_IP, onIp, nullptr) == ESP_OK;
    if (!listening) return false;
  }
  if (!keepTrying) {
    wifi_config_t w = {};
    memcpy(w.sta.ssid, c.ssid, strnlen(c.ssid, sizeof w.sta.ssid));
    memcpy(w.sta.password, c.pass, strnlen(c.pass, sizeof w.sta.password));
    w.sta.scan_method = WIFI_ALL_CHANNEL_SCAN;  // der stärkste Router, nicht der erste
    w.sta.sort_method = WIFI_CONNECT_AP_BY_SIGNAL;
    w.sta.sae_pwe_h2e = WPA3_SAE_PWE_BOTH;
    w.sta.pmf_cfg.capable = true;
    if (esp_wifi_set_storage(WIFI_STORAGE_RAM) != ESP_OK || esp_wifi_set_config(WIFI_IF_STA, &w) != ESP_OK) return false;
    keepTrying = true;
    esp_wifi_connect();
  }
  return xEventGroupWaitBits(events, GOT_IP, pdFALSE, pdTRUE, pdMS_TO_TICKS(timeoutMs)) & GOT_IP;
}

bool wifiConnected() { return events && (xEventGroupGetBits(events) & GOT_IP); }

int wifiRssi() {
  int rssi = 0;
  return esp_wifi_sta_get_rssi(&rssi) == ESP_OK ? rssi : 0;
}

bool Buffer::append(const uint8_t* d, size_t n) {
  if (size + n > capacity_) {
    size_t want = std::max(size + n, capacity_ * 2);
    want = std::max<size_t>(want, 32 * 1024);
    uint8_t* bigger = (uint8_t*)heap_caps_realloc(data, want, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (!bigger) return false;
    data = bigger;
    capacity_ = want;
  }
  memcpy(data + size, d, n);
  size += n;
  return true;
}

void Buffer::clear() {
  heap_caps_free(data);
  data = nullptr;
  size = capacity_ = 0;
}

int fetchImage(const std::string& secret, int batteryPct, Buffer& out, uint32_t& sleepS) {
  out.clear();
  Client c(core::imageUrl(imageServer, secret, batteryPct), HTTP_METHOD_GET);
  int code = c.run("", esphome::millis() + 40000, [&](const uint8_t* d, size_t n) {
    return out.size + n <= MAX_IMAGE && out.append(d, n);
  });
  sleepS = c.sleepS;
  return code;
}

int postReport(const std::string& secret, const std::string& body, std::string& reply) {
  reply.clear();
  Client c(deviceServer + "/functions/v1/device", HTTP_METHOD_POST);
  if (!c.h) return -1;
  esp_http_client_set_header(c.h, "Content-Type", "application/json");
  esp_http_client_set_header(c.h, "x-device-secret", secret.c_str());
  return c.run(body, esphome::millis() + 30000, [&](const uint8_t* d, size_t n) {
    if (reply.size() + n > MAX_REPLY) return false;
    reply.append((const char*)d, n);
    return true;
  });
}

bool download(const std::string& url, uint32_t size, uint32_t deadlineMs, const Sink& sink) {
  uint32_t got = 0;
  Client c(url, HTTP_METHOD_GET);
  int code = c.run("", deadlineMs, [&](const uint8_t* d, size_t n) {
    // Vor dem ersten Byte prüfen: Eine Fehlerseite gehört nicht in den Slot
    if (esp_http_client_get_status_code(c.h) != 200 || n > size - got) return false;
    got += n;
    return sink(d, n);
  });
  return code == 200 && got == size;
}

Reach checkServer() {
  if (!tcpReachable(imageServer)) return Reach::NoInternet;
  // Ohne Schlüssel lehnt der Server ab, ohne etwas zu speichern. Jede geprüfte Antwort genügt,
  // aber nicht die Weiterleitung einer Hotel-Anmeldeseite: Die hat kein gültiges Zertifikat.
  Client c(imageServer + "/api/epaper.png", HTTP_METHOD_GET);
  int code = c.run("", esphome::millis() + 15000, [](const uint8_t*, size_t) { return true; });
  return code > 0 ? Reach::Online : Reach::ServerUnreachable;
}

}  // namespace hans
