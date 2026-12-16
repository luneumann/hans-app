#pragma once
#include <cstddef>
#include <string>

namespace hans {
// ECDSA P-256 über SHA-256 des Textes, gegen einen öffentlichen Schlüssel (PEM mit Null am Ende)
bool signedBy(const char* pem, size_t sizeWithNull, const std::string& text, const std::string& der);
// Ist das ein lesbarer P-256-Schlüssel? Nur für den Test.
bool readableKey(const char* pem, size_t sizeWithNull);
// Gegen Haupt- und Ersatzschlüssel aus keys.h
bool verifySignature(const std::string& text, const std::string& der);
}  // namespace hans
