//! vicem-runtime — the part of ViceM that touches the machine.
//!
//! The compat-layer runtime as a first-class object: a pinned catalog, the layer
//! built from source (the tarball's bytes verified before anything is unpacked),
//! the Agility SDK verified and installed, a capability preflight, hardware-class
//! profiles, a firewalled launch with the game's output in a file (never a pipe),
//! telemetry read from the layer's log, a clean stop, save backups, the shader
//! pre-warm, and the egress posture stated as facts. Also the plugin's loopback
//! pipe and the SixM session transport ViceM holds — the game process itself never
//! gets a network. Windows-only by nature; the brains it feeds live in vicem-core.

pub mod agility;
pub mod backup;
pub mod build;
pub mod catalog;
pub mod fetch;
pub mod home;
pub mod launch;
pub mod pipe;
pub mod partner;
pub mod posture;
pub mod preflight;
pub mod prewarm;
pub mod service;
pub mod telemetry;
pub mod transport;
