/* The little that js/encode-worker.js needs of LAME: one channel in, constant bitrate MP3 out. */
#include <lame.h>
#include <emscripten.h>

#define SAMPLES 16384

static lame_t lame;
static float input[SAMPLES];
static unsigned char output[SAMPLES * 5 / 4 + 7200]; /* the most LAME can need, see lame.h */

/* LAME's messages have nowhere to go. */
static void quiet(const char *format, va_list ap) { (void) format; (void) ap; }

EMSCRIPTEN_KEEPALIVE float *input_at(void) { return input; }
EMSCRIPTEN_KEEPALIVE int input_size(void) { return SAMPLES; }
EMSCRIPTEN_KEEPALIVE unsigned char *output_at(void) { return output; }

/* Returns 0, or a negative number when LAME refuses. */
EMSCRIPTEN_KEEPALIVE int start(int rate, int output_rate, int bitrate) {
  lame = lame_init();
  if (!lame) return -1;
  lame_set_errorf(lame, quiet);
  lame_set_debugf(lame, quiet);
  lame_set_msgf(lame, quiet);
  lame_set_num_channels(lame, 1);
  lame_set_in_samplerate(lame, rate);
  lame_set_out_samplerate(lame, output_rate);
  lame_set_VBR(lame, vbr_off);
  lame_set_brate(lame, bitrate);
  lame_set_bWriteVbrTag(lame, 0);
  lame_set_write_id3tag_automatic(lame, 0);
  return lame_init_params(lame);
}

/* Both return the number of bytes in output, or a negative number. */
EMSCRIPTEN_KEEPALIVE int encode(int samples) {
  return lame_encode_buffer_ieee_float(lame, input, input, samples, output, sizeof output);
}
EMSCRIPTEN_KEEPALIVE int finish(void) { return lame_encode_flush(lame, output, sizeof output); }
