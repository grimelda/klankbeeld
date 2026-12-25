#!/bin/sh
# Builds vendor/mp3.wasm from the source of LAME and encoder.c.
#
#   vendor/lame/build.sh [output]
#
# Needs Emscripten: "apt install emscripten" on Ubuntu 24.04 gives the same bytes as the
# file in this repository. Set LAME_SOURCE to an unpacked LAME 3.100 to download nothing.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
output=${1:-$here/../mp3.wasm}
sum=ddfe36cab873794038ae2c1210557ad34857a4b6bdc515785d1da9e175b1da1e
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

if [ -z "${LAME_SOURCE:-}" ]; then
  curl -fsSL --retry 3 -o "$work/lame.tar.gz" https://downloads.sourceforge.net/project/lame/lame/3.100/lame-3.100.tar.gz
  echo "$sum  $work/lame.tar.gz" | sha256sum -c - > /dev/null
  tar xzf "$work/lame.tar.gz" -C "$work"
  LAME_SOURCE=$work/lame-3.100
fi

# What LAME's configure would find out.
cat > "$work/config.h" <<'H'
#define STDC_HEADERS 1
#define HAVE_ERRNO_H 1
#define HAVE_FCNTL_H 1
#define HAVE_LIMITS_H 1
#define HAVE_STDINT_H 1
#define HAVE_STRCHR 1
#define HAVE_MEMCPY 1
#define PACKAGE "lame"
#define SIZEOF_DOUBLE 8
#define SIZEOF_FLOAT 4
#define SIZEOF_INT 4
#define SIZEOF_LONG 4
#define SIZEOF_LONG_LONG 8
#define SIZEOF_SHORT 2
#define TAKEHIRO_IEEE754_HACK 1
#define USE_FAST_LOG 1
#include <stdint.h>
typedef float ieee754_float32_t;
typedef double ieee754_float64_t;
H

# From inside the source, so that no path of this machine ends up in the result.
cd "$LAME_SOURCE/libmp3lame"
cp "$here/encoder.c" "$work/encoder.c"
emcc -Oz -flto -w -DNDEBUG -DNO_STDIO -DHAVE_CONFIG_H "-I$work" -I. -I../include -I../mpglib \
  ./*.c "$work/encoder.c" --no-entry \
  -s STANDALONE_WASM=1 -s ALLOW_MEMORY_GROWTH=1 -s MALLOC=emmalloc -Wl,--strip-all \
  -o "$work/mp3.wasm"
cp "$work/mp3.wasm" "$output"
