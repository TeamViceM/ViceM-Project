/* try-it/main.c — reads the sample hand-off and prints what a client would get.
 * (read_session.c comes FIRST: it defines _CRT_SECURE_NO_WARNINGS, which has to
 * precede every C-runtime header in the file, or MSVC nags C4996 at them.) */
#include "../read_session.c"

int main(void)
{
    struct vicem_session s;
    int r = vicem_read_session(&s);
    if (r != 0) {
        printf("no hand-off (reason %d): stay offline\n", r);
        return 1;
    }
    printf("server=%s\ncode=%s\nname=%s\nexpires=%s (%s)\n", s.server, s.code, s.name, s.expires,
           vicem_session_expired(&s) ? "expired" : "valid");
    return vicem_session_expired(&s);
}
