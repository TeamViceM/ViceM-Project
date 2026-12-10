"""A stranger's knock on ViceM's pipe: connect, read one line, close. A stranger
gets DENY — which proves the pipe is alive and the gate works. Read-only."""
import ctypes
import ctypes.wintypes as w
import sys
import time

k = ctypes.windll.kernel32
k.CreateFileW.restype = ctypes.c_void_p
k.CreateFileW.argtypes = [w.LPCWSTR, w.DWORD, w.DWORD, ctypes.c_void_p, w.DWORD, w.DWORD, ctypes.c_void_p]
INVALID = ctypes.c_void_p(-1).value
name = sys.argv[1] if len(sys.argv) > 1 else r"\\.\pipe\vicem-sixm"
print("name", repr(name), "len", len(name))
t0 = time.time()
h = k.CreateFileW(name, 0xC0000000, 0, None, 3, 0, None)
err = k.GetLastError()
print("handle", hex(h) if h not in (None, 0, INVALID) else "INVALID", "· err", err, "· after", round(time.time() - t0, 3), "s")
if h in (None, 0, INVALID):
    sys.exit(1)
# the server judges the pid first (up to 1 s if no launch is expected), then writes
buf = ctypes.create_string_buffer(4096)
n = w.DWORD()
ok = k.ReadFile(ctypes.c_void_p(h), buf, 4096, ctypes.byref(n), None)
print("read", ok, n.value, buf.raw[: n.value])
k.CloseHandle(ctypes.c_void_p(h))
