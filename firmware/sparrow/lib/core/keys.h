// Die zwei zentralen öffentlichen Schlüssel aus luki-dev (docs/UPDATES.md, „Schlüssel“).
// Öffentlich, gehören ins Repo. Dieselben wie in supabase/functions/release/keys.ts, das prüft
// ein Test. flash.sh und release.sh lehnen ein Image ab, in dem sie nicht wörtlich stehen.
#pragma once

namespace core {

// Hauptschlüssel (Secure Enclave)
constexpr char KEY_MAIN[] = R"(-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEdLoT8Ja7/33qel309W/1uBdk/0xg
llhZZwR4nU8w9c5WSjhFXfvxNtQse3wfBAWqWVB2g9R3l5QJFdGpfUsJyA==
-----END PUBLIC KEY-----
)";

// Ersatzschlüssel
constexpr char KEY_BACKUP[] = R"(-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE9MJikGkRl6kRTHc9regkdMJHHXqQ
7gqXmdmjf0Tk8kdQWZb0Vl21Z+cKNaa1zNYOmt/xgyLplmvAVIyobU4YLg==
-----END PUBLIC KEY-----
)";

}  // namespace core
