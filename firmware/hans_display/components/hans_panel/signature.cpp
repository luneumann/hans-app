// Nur mbedtls, kein ESPHome: test/test.sh prüft diese Datei am Mac mit echten Signaturen.
#include "signature.h"

#include <mbedtls/ecp.h>
#include <mbedtls/pk.h>
#include <mbedtls/sha256.h>

#include "keys.h"

namespace hans {

bool signedBy(const char* pem, size_t sizeWithNull, const std::string& text, const std::string& der) {
  uint8_t hash[32];
  if (mbedtls_sha256((const uint8_t*)text.data(), text.size(), hash, 0) != 0) return false;
  mbedtls_pk_context pk;
  mbedtls_pk_init(&pk);
  bool ok = mbedtls_pk_parse_public_key(&pk, (const uint8_t*)pem, sizeWithNull) == 0 &&
            mbedtls_pk_can_do(&pk, MBEDTLS_PK_ECDSA) && mbedtls_pk_get_bitlen(&pk) == 256 &&
            mbedtls_pk_verify(&pk, MBEDTLS_MD_SHA256, hash, sizeof hash, (const uint8_t*)der.data(), der.size()) == 0;
  mbedtls_pk_free(&pk);
  return ok;
}

bool readableKey(const char* pem, size_t sizeWithNull) {
  mbedtls_pk_context pk;
  mbedtls_pk_init(&pk);
  bool ok = mbedtls_pk_parse_public_key(&pk, (const uint8_t*)pem, sizeWithNull) == 0 &&
            mbedtls_pk_can_do(&pk, MBEDTLS_PK_ECDSA) && mbedtls_pk_get_bitlen(&pk) == 256;
  mbedtls_pk_free(&pk);
  return ok;
}

bool verifySignature(const std::string& text, const std::string& der) {
  return signedBy(core::KEY_MAIN, sizeof core::KEY_MAIN, text, der) ||
         signedBy(core::KEY_BACKUP, sizeof core::KEY_BACKUP, text, der);
}

}  // namespace hans
