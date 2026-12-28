#include <errno.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

__attribute__((unused)) static void print_value(int64_t value, const char *const *names) {
  if (names) printf(" %s", names[value]);
  else printf(" %" PRId64, value);
}

static bool read_value(const char *word, const char *const *names, int64_t *value) {
  if (names) {
    for (int64_t i = 0; names[i]; i++) {
      if (strcmp(names[i], word) == 0) {
        *value = i;
        return true;
      }
    }
    return false;
  }
  const char *digits = word[0] == '-' ? word + 1 : word;
  if (!*digits || digits[strspn(digits, "0123456789")]) return false;
  errno = 0;
  *value = strtoll(word, NULL, 10);
  return errno == 0;
}

static int run_lines(int argc, char **argv, void (*start)(int64_t), bool (*handle)(int64_t, char **, int),
  char *line, int size, char **words, int most) {
  FILE *input = argc > 1 ? fopen(argv[1], "r") : stdin;
  if (argc == 2 && !input) {
    fprintf(stderr, "%s: %s\n", argv[1], strerror(errno));
    return 2;
  }
  if (argc > 2) {
    fprintf(stderr, "Usage: %s [events]\n", argv[0]);
    return 2;
  }
  bool started = false;
  int status = 0;
  for (uint64_t number = 1; status == 0 && fgets(line, size, input); number++) {
    bool whole = strchr(line, '\n') || feof(input);
    int count = 0;
    for (char *word = strtok(line, " \t\r\n"); word && count < most; word = strtok(NULL, " \t\r\n")) words[count++] = word;
    if (whole && count == 0) continue;
    int64_t now;
    bool valid = whole && count < most && read_value(words[0], NULL, &now) && now >= 0;
    if (valid && !started) {
      start(now);
      started = true;
    }
    if (!valid || !handle(now, words + 1, count - 1)) {
      fflush(stdout);
      fprintf(stderr, "line %" PRIu64 ": invalid time, event or value\n", number);
      status = 2;
    }
    // A host reading through a pipe must see the outputs of an event before it sends the next one.
    fflush(stdout);
  }
  if (ferror(input) || ferror(stdout)) {
    fprintf(stderr, "read or write failed\n");
    status = 2;
  }
  if (input != stdin) fclose(input);
  return status;
}
