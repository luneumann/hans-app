#include "server.h"

#include <esp_http_client.h>
#include <fcntl.h>
#include <lwip/netdb.h>
#include <lwip/sockets.h>

#include "supabase_url.h"  // legt supabase_url.py beim Bauen an

// Nicht über <esp_crt_bundle.h>: Arduinos WiFiClientSecure hat eine andere Datei dieses Namens
extern "C" esp_err_t esp_crt_bundle_attach(void* conf);

namespace {
constexpr const char* URL = SUPABASE_URL "/functions/v1/device";

esp_http_client_handle_t open(esp_http_client_method_t method) {
  esp_http_client_config_t c = {};
  c.url = URL;
  c.method = method;
  c.timeout_ms = 10000;
  c.crt_bundle_attach = esp_crt_bundle_attach;  // Zertifikat gegen die Mozilla-Liste prüfen
  c.disable_auto_redirect = true;               // der Schlüssel geht nur an diese Adresse
  c.max_authorization_retries = -1;             // 401 ist eine Antwort, kein Anlass für einen zweiten Versuch
  c.buffer_size_tx = 1024;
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
}  // namespace

int postReport(const Identity& id, const std::string& body) {
  esp_http_client_handle_t h = open(HTTP_METHOD_POST);
  if (!h) return -1;
  esp_http_client_set_header(h, "Content-Type", "application/json");
  esp_http_client_set_header(h, "x-device-id", id.id.c_str());
  esp_http_client_set_header(h, "x-device-secret", id.secret.c_str());
  esp_http_client_set_post_field(h, body.data(), body.size());
  return run(h);
}

Reach checkServer() {
  if (!tcpReachable()) return Reach::NoInternet;
  // Ein GET lehnt die Function ab, ohne etwas zu speichern. Jede geprüfte Antwort genügt.
  esp_http_client_handle_t h = open(HTTP_METHOD_GET);
  return h && run(h) > 0 ? Reach::Online : Reach::ServerUnreachable;
}
