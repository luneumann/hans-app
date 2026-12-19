#include "server.h"

#include <Arduino.h>
#include <esp_http_client.h>
#include <fcntl.h>
#include <lwip/netdb.h>
#include <lwip/sockets.h>
#include <strings.h>

#include <algorithm>
#include <memory>

#include "core.h"
#include "supabase_url.h"  // legt supabase_url.py beim Bauen an

// Nicht über <esp_crt_bundle.h>: Arduinos WiFiClientSecure hat eine andere Datei dieses Namens
extern "C" esp_err_t esp_crt_bundle_attach(void* conf);

namespace {
constexpr const char* URL = SUPABASE_URL "/functions/v1/device";
constexpr size_t MAX_REPLY = 4096;

esp_err_t collect(esp_http_client_event_t* e) {
  if (e->event_id != HTTP_EVENT_ON_DATA || !e->user_data) return ESP_OK;
  std::string& out = *(std::string*)e->user_data;
  // Ein Byte über der Grenze merkt sich "zu lang", mehr kommt nicht in den Speicher
  out.append((const char*)e->data, std::min((size_t)e->data_len, MAX_REPLY + 1 - out.size()));
  return ESP_OK;
}

esp_http_client_handle_t open(const char* url, esp_http_client_method_t method, std::string* reply = nullptr) {
  esp_http_client_config_t c = {};
  c.url = url;
  c.method = method;
  c.timeout_ms = 10000;
  c.crt_bundle_attach = esp_crt_bundle_attach;  // Zertifikat gegen die Mozilla-Liste prüfen
  c.disable_auto_redirect = true;               // der Schlüssel geht nur an diese Adresse
  c.max_authorization_retries = -1;             // 401 ist eine Antwort, kein Anlass für einen zweiten Versuch
  c.buffer_size = 2048;
  c.buffer_size_tx = 2560;  // die Download-Adresse steht in einer Zeile, core::safeUrl erlaubt 2000 Zeichen
  c.event_handler = collect;
  c.user_data = reply;
  return esp_http_client_init(&c);
}

int run(esp_http_client_handle_t h) {
  esp_err_t err = esp_http_client_perform(h);
  int code = esp_http_client_get_status_code(h);
  esp_http_client_cleanup(h);
  return err == ESP_OK && code > 0 ? code : -1;
}

bool tcpReachable() {
  std::string host = SUPABASE_URL + 8;  // ohne "https://"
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
      ok = select(s + 1, nullptr, &w, nullptr, &t) == 1 &&
           getsockopt(s, SOL_SOCKET, SO_ERROR, &err, &n) == 0 && err == 0;
    }
    close(s);
  }
  freeaddrinfo(res);
  return ok;
}

esp_err_t keepLocation(esp_http_client_event_t* e) {
  if (e->event_id == HTTP_EVENT_ON_HEADER && strcasecmp(e->header_key, "Location") == 0)
    *(std::string*)e->user_data = e->header_value;
  return ESP_OK;
}

// Fragt den Server unverschlüsselt, ohne Geräte-ID und Schlüssel. HTTP-Status oder -1 ohne Antwort.
int askPlain(std::string& location) {
  const std::string url = std::string("http://") + (SUPABASE_URL + 8) + "/";
  esp_http_client_config_t c = {};
  c.url = url.c_str();
  c.timeout_ms = 5000;
  c.event_handler = keepLocation;
  c.user_data = &location;
  esp_http_client_handle_t h = esp_http_client_init(&c);
  if (!h) return -1;
  // Nicht perform(): Das behandelt die Weiterleitung selbst. Hier ist sie schon die Antwort.
  int code = -1;
  if (esp_http_client_open(h, 0) == ESP_OK) {
    esp_http_client_fetch_headers(h);  // die Länge ist egal, ohne Antwort bleibt der Status <= 0
    code = esp_http_client_get_status_code(h);
  }
  esp_http_client_cleanup(h);
  return code > 0 ? code : -1;
}
}  // namespace

int postReport(const Identity& id, const std::string& body, std::string& reply) {
  reply.clear();
  esp_http_client_handle_t h = open(URL, HTTP_METHOD_POST, &reply);
  if (!h) return -1;
  esp_http_client_set_header(h, "Content-Type", "application/json");
  esp_http_client_set_header(h, "x-device-id", id.id.c_str());
  esp_http_client_set_header(h, "x-device-secret", id.secret.c_str());
  esp_http_client_set_post_field(h, body.data(), body.size());
  int code = run(h);
  if (reply.size() > MAX_REPLY) reply.clear();
  return code;
}

bool download(const std::string& url, uint32_t size, uint32_t deadlineMs,
              const std::function<bool(const uint8_t*, size_t)>& sink) {
  constexpr size_t CHUNK = 4096;
  std::unique_ptr<uint8_t[]> buf(new (std::nothrow) uint8_t[CHUNK]);
  esp_http_client_handle_t h = buf ? open(url.c_str(), HTTP_METHOD_GET) : nullptr;
  if (!h) return false;
  uint32_t got = 0;
  if (esp_http_client_open(h, 0) == ESP_OK) {
    int length = esp_http_client_fetch_headers(h);
    int code = esp_http_client_get_status_code(h);
    Serial.printf("[Update] HTTP %d, %d Bytes\n", code, length);
    if (code == 200 && (length <= 0 || (uint32_t)length == size)) {  // <= 0: ohne Längenangabe
      while (got < size && (int32_t)(millis() - deadlineMs) < 0) {
        int n = esp_http_client_read(h, (char*)buf.get(), std::min((uint32_t)CHUNK, size - got));
        if (n <= 0 || !sink(buf.get(), n)) break;
        got += n;
      }
    }
  }
  esp_http_client_cleanup(h);
  return got == size;
}

Reach checkServer() {
  if (!tcpReachable()) return Reach::NoInternet;
  // Erst ohne TLS: Die TLS-Prüfung scheiterte hier mit 1.1.0 trotz gutem WLAN, Ursache ungeklärt
  // (ENTWICKLUNG.md). Geprüft wird das Zertifikat bei jeder Meldung.
  std::string location;
  int code = askPlain(location);
  Serial.printf("[Prüfung] ohne TLS: HTTP %d, freier Speicher %u, größter Block %u\n", code,
                (unsigned)ESP.getFreeHeap(), (unsigned)ESP.getMaxAllocHeap());
  if (code > 0) return core::redirectsToServer(code, location, SUPABASE_URL) ? Reach::Online : Reach::ServerUnreachable;
  // Keine Antwort, etwa weil der Router Port 80 sperrt: doch mit TLS. Ein GET lehnt die Function ab,
  // ohne etwas zu speichern. Jede geprüfte Antwort genügt.
  esp_http_client_handle_t h = open(URL, HTTP_METHOD_GET);
  code = h ? run(h) : -1;
  Serial.printf("[Prüfung] mit TLS: HTTP %d\n", code);
  return code > 0 ? Reach::Online : Reach::ServerUnreachable;
}
