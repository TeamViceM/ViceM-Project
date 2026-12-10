/* read_session.c — ViceM's partner hand-off, read in plain C (the C runtime only).
 * Free to paste into a client. The contract: README.md beside this file.
 * Pasting under MSVC: this file (or its _CRT_SECURE_NO_WARNINGS) must come
 * before any C-runtime header of yours, or the compiler nags C4996 at each of
 * these plain functions.
 *
 *     struct vicem_session s;
 *     if (vicem_read_session(&s) == 0) { /* read: s.server, s.code, s.name, s.expires * / }
 *     else { /* 1 = no hand-off, 2 = another version, 3 = not whole: stay offline * / }
 */
#define _CRT_SECURE_NO_WARNINGS
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>

#define VICEM_VERSION "1"

struct vicem_session {
    char server[256];
    char code[65];
    char name[64];
    char expires[32]; /* as written: 2026-12-09T19:40:00Z */
};

/* The folder: VICEM_PARTNER_DIR, else %LOCALAPPDATA%/ViceM/partner. 0 when there is none. */
static int vicem_dir(char *out, size_t cap)
{
    const char *dir = getenv("VICEM_PARTNER_DIR");
    if (dir && *dir) {
        if (strlen(dir) + 1 > cap) return 0;
        strcpy(out, dir);
        return 1;
    }
    dir = getenv("LOCALAPPDATA");
    if (!dir || *dir == '\0') return 0;
    if (strlen(dir) + strlen("/ViceM/partner") + 1 > cap) return 0;
    strcpy(out, dir);
    strcat(out, "/ViceM/partner");
    return 1;
}

/* One key=value line into `out` when the key is `key`; split at the FIRST '='. */
static void vicem_field(const char *line, const char *key, char *out, size_t cap)
{
    size_t n = strlen(key);
    if (strncmp(line, key, n) != 0 || line[n] != '=') return;
    const char *v = line + n + 1;
    size_t i = 0;
    for (; v[i] && v[i] != '\r' && v[i] != '\n' && i + 1 < cap; i++) out[i] = v[i];
    out[i] = '\0';
}

/* 2026-12-09T19:40:00Z (UTC) -> milliseconds since 1970; 0 when unreadable. */
static long long vicem_epoch_ms(const char *s)
{
    int y, mo, d, h, mi, se;
    if (strlen(s) != 20 || sscanf(s, "%4d-%2d-%2dT%2d:%2d:%2dZ", &y, &mo, &d, &h, &mi, &se) != 6) return 0;
    struct tm t;
    memset(&t, 0, sizeof t);
    t.tm_year = y - 1900; t.tm_mon = mo - 1; t.tm_mday = d;
    t.tm_hour = h; t.tm_min = mi; t.tm_sec = se;
    return (long long)_mkgmtime64(&t) * 1000;
}

int vicem_session_expired(const struct vicem_session *s)
{
    long long expires = vicem_epoch_ms(s->expires);
    return expires == 0 || expires <= (long long)time(NULL) * 1000;
}

int vicem_read_session(struct vicem_session *s)
{
    char path[1024];
    if (!vicem_dir(path, sizeof path - sizeof "/session.txt")) return 1;
    strcat(path, "/session.txt");
    FILE *f = fopen(path, "rb");
    if (!f) return 1; /* no hand-off: the player is not joining */
    memset(s, 0, sizeof *s);
    char version[8] = "";
    char line[1024];
    while (fgets(line, sizeof line, f)) {
        vicem_field(line, "v", version, sizeof version);
        vicem_field(line, "server", s->server, sizeof s->server);
        vicem_field(line, "code", s->code, sizeof s->code);
        vicem_field(line, "name", s->name, sizeof s->name);
        vicem_field(line, "expires", s->expires, sizeof s->expires);
    }
    fclose(f);
    if (strcmp(version, VICEM_VERSION) != 0) return 2; /* another version: refuse it */
    if (s->server[0] == '\0' || s->expires[0] == '\0') return 3;
    return 0;
}
