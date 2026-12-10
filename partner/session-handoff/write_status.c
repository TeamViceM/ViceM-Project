/* write_status.c — the lines that report a status, written so a reader never sees
 * half a file: a temporary file, then the rename. Call at most once a second.
 *
 *     vicem_write_status("in_session", 2, "");
 */
#define _CRT_SECURE_NO_WARNINGS
#include <windows.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* The folder: VICEM_PARTNER_DIR, else %LOCALAPPDATA%/ViceM/partner. 0 when there is none.
 * (The same function as read_session.c — each file stands alone on purpose.) */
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

int vicem_write_status(const char *state, int players, const char *detail)
{
    char dir[1024], path[1100], tmp[1100];
    if (!vicem_dir(dir, sizeof dir)) return 0;
    CreateDirectoryA(dir, NULL); /* already there is fine */
    sprintf(path, "%s/status.txt", dir);
    sprintf(tmp, "%s/status.txt.tmp", dir);
    FILE *f = fopen(tmp, "wb");
    if (!f) return 0;
    int ok = fprintf(f, "v=1\nstate=%s\nplayers=%d\ndetail=", state, players) >= 0;
    for (const char *p = detail ? detail : ""; ok && *p; p++) /* a detail is one line */
        ok = fputc(*p == '\r' || *p == '\n' ? ' ' : *p, f) != EOF;
    ok = ok && fputc('\n', f) != EOF;
    fclose(f);
    if (!ok) return 0;
    return MoveFileExA(tmp, path, MOVEFILE_REPLACE_EXISTING) != 0;
}
