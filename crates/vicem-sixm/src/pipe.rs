//! The client side of the pipe, shared by the plugin's thread and the fake: open
//! `\\.\pipe\<name>` (synchronous, byte mode), write a line, and read what is there —
//! never a read left pending. One synchronous pipe handle is one file object: a read
//! waiting on one thread holds every other I/O on that handle (a beat's write would
//! sit behind it), so the plugin POLLS (`available`) and reads only what ViceM has
//! already written. One thread, nothing ever blocked but the poll's own sleep.

use std::{
    fs::File,
    io::{self, Read, Write},
    os::windows::io::{AsRawHandle, FromRawHandle},
    time::Duration,
};

use windows_sys::Win32::Foundation::{GENERIC_READ, GENERIC_WRITE, INVALID_HANDLE_VALUE};
use windows_sys::Win32::Storage::FileSystem::{CreateFileW, OPEN_EXISTING};
use windows_sys::Win32::System::Pipes::PeekNamedPipe;

/// The pipe's name: `VICEM_PIPE` (a check names its own), else the one ViceM hosts.
pub fn default_name() -> String {
    std::env::var("VICEM_PIPE").unwrap_or_else(|_| "vicem-sixm".into())
}

/// One try at the pipe; `None` when it is not there (yet) or busy.
pub fn connect(name: &str) -> Option<File> {
    let wide: Vec<u16> = format!(r"\\.\pipe\{name}").encode_utf16().chain([0]).collect();
    let h = unsafe { CreateFileW(wide.as_ptr(), GENERIC_READ | GENERIC_WRITE, 0, std::ptr::null(), OPEN_EXISTING, 0, std::ptr::null_mut()) };
    if h == INVALID_HANDLE_VALUE {
        return None;
    }
    Some(unsafe { File::from_raw_handle(h as _) })
}

/// The pipe, waited for: up to `for_`, looking every `every`.
pub fn open(name: &str, for_: Duration, every: Duration) -> Option<File> {
    let start = std::time::Instant::now();
    loop {
        if let Some(f) = connect(name) {
            return Some(f);
        }
        if start.elapsed() >= for_ {
            return None;
        }
        std::thread::sleep(every);
    }
}

pub fn write_line(f: &mut File, line: &str) -> io::Result<()> {
    writeln!(f, "{line}")
}

/// How many bytes ViceM has written that we have not read. Never blocks. An error is
/// the pipe gone (ViceM exited: ERROR_BROKEN_PIPE, or its end closed).
pub fn available(f: &File) -> io::Result<usize> {
    let mut avail = 0u32;
    let ok = unsafe { PeekNamedPipe(f.as_raw_handle() as _, std::ptr::null_mut(), 0, std::ptr::null_mut(), &mut avail, std::ptr::null_mut()) };
    if ok == 0 {
        return Err(io::Error::last_os_error());
    }
    Ok(avail as usize)
}

/// Exactly `n` bytes into `into` — `available` promised them, so this never waits.
pub fn take(f: &mut File, n: usize, into: &mut Vec<u8>) -> io::Result<()> {
    let start = into.len();
    into.resize(start + n, 0);
    f.read_exact(&mut into[start..])
}
