//! The personal stores' file — `store.json` under the ViceM home: one map of
//! the UI's keys to JSON values, owned by the service (the ONE owner, the way
//! `state.json` is the runtime manager's), written whole on every change. The
//! keys are the UI's own (`vicem.profile`, `vicem.friends`, …) — the names they
//! had in the browser's localStorage, so moving them was a copy, never a rename.
//! The file is read at start and saved after every write; nothing here knows
//! what a key means.

use std::collections::BTreeMap;
use std::path::Path;

use serde_json::Value;

#[derive(Debug, Default, Clone)]
pub struct Store {
    pub data: BTreeMap<String, Value>,
}

impl Store {
    /// The file, or an empty store when there is none yet. A corrupt file is an
    /// error with the file's name in it — shown, never a panic.
    pub fn open(path: &Path) -> Result<Self, String> {
        if !path.exists() {
            return Ok(Store::default());
        }
        let text = std::fs::read_to_string(path).map_err(|e| format!("{}: {e}", name(path)))?;
        let data: BTreeMap<String, Value> = serde_json::from_str(&text).map_err(|e| format!("{}: {e}", name(path)))?;
        Ok(Store { data })
    }

    pub fn get(&self, key: &str) -> Option<&Value> {
        self.data.get(key)
    }

    /// Sets one key; the value it had, if any.
    pub fn put(&mut self, key: &str, value: Value) -> Option<Value> {
        self.data.insert(key.to_string(), value)
    }

    pub fn remove(&mut self, key: &str) -> Option<Value> {
        self.data.remove(key)
    }

    /// Upserts every entry (the migration's bulk write).
    pub fn merge(&mut self, entries: BTreeMap<String, Value>) {
        self.data.extend(entries);
    }

    /// The whole map, written whole: to `<path>.tmp` first, then renamed over
    /// the file — a save that dies halfway leaves the last good file in place.
    pub fn save(&self, path: &Path) -> Result<(), String> {
        let text = serde_json::to_string_pretty(self).map_err(|e| e.to_string())?;
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, text).map_err(|e| format!("{}: {e}", name(&tmp)))?;
        std::fs::rename(&tmp, path).map_err(|e| format!("{}: {e}", name(path)))
    }
}

impl serde::Serialize for Store {
    fn serialize<S: serde::Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        self.data.serialize(serializer)
    }
}

fn name(path: &Path) -> String {
    path.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn a_missing_file_is_an_empty_store_and_a_corrupt_one_is_an_error() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("store.json");
        let s = Store::open(&path).unwrap();
        assert!(s.get("vicem.profile").is_none());
        std::fs::write(&path, b"{nope").unwrap();
        let err = Store::open(&path).unwrap_err();
        assert!(err.starts_with("store.json:"), "{err}");
        std::fs::write(&path, b"[1, 2]").unwrap();
        assert!(Store::open(&path).unwrap_err().starts_with("store.json:"), "a non-object is not a store");
    }

    #[test]
    fn the_store_round_trips_and_saves_whole() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("store.json");
        let mut s = Store::open(&path).unwrap();
        assert_eq!(s.put("vicem.friends", json!(["a", "b"])), None);
        assert_eq!(s.put("vicem.friends", json!(["a"])), Some(json!(["a", "b"])), "put returns the old value");
        s.merge(BTreeMap::from([("vicem.x".into(), json!(1))]));
        s.save(&path).unwrap();
        assert!(!path.with_extension("json.tmp").exists(), "the temp file is gone after the rename");
        let mut back = Store::open(&path).unwrap();
        assert_eq!(back.get("vicem.friends"), Some(&json!(["a"])));
        assert_eq!(back.get("vicem.x"), Some(&json!(1)));
        assert_eq!(back.remove("vicem.x"), Some(json!(1)));
        assert!(back.get("vicem.x").is_none());
        assert_eq!(serde_json::to_value(&back).unwrap(), json!({ "vicem.friends": ["a"] }), "the wire shape is the map itself");
    }
}
