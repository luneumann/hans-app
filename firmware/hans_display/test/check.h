// Kleinstmöglicher Ersatz für ein Testwerkzeug, damit nichts installiert werden muss
#pragma once
#include <cstdio>
#include <cstdlib>
#include <string>

inline void fail(const char* file, int line, const std::string& what) {
  printf("FEHLER %s:%d  %s\n", file, line, what.c_str());
  exit(1);
}
inline std::string show(const std::string& v) { return v; }
template <typename T>
std::string show(T v) { return std::to_string(v); }

#define YES(c) do { if (!(c)) fail(__FILE__, __LINE__, #c); } while (0)
#define NO(c) YES(!(c))
#define SAME(want, got) do { auto w_ = (want); auto g_ = (got); if (!(g_ == w_)) fail(__FILE__, __LINE__, std::string(#got) + " = " + show(g_) + ", erwartet " + show(w_)); } while (0)
#define RUN(f) do { f(); printf("ok  %s\n", #f); } while (0)
