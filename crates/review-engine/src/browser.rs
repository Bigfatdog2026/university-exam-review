//! Single-threaded browser bridge. JS writes UTF-8 into an owned buffer and
//! copies the result before the next call. No raw pointers are dereferenced here.
use crate::{
    Bundle, Catalog,
    schedule::{Action, Record},
    search::Filter,
};
use serde::Deserialize;
use std::cell::RefCell;

thread_local! {
    static BUFFER:RefCell<Vec<u8>>=const{RefCell::new(Vec::new())};
    static CATALOG:RefCell<Option<Catalog>>=const{RefCell::new(None)};
}
#[derive(Deserialize)]
struct Change {
    record: Option<Record>,
    action: Action,
    now: i64,
}

#[unsafe(no_mangle)]
pub extern "C" fn reserve(n: usize) -> *mut u8 {
    BUFFER.with_borrow_mut(|b| {
        b.resize(n, 0);
        b.as_mut_ptr()
    })
}
#[unsafe(no_mangle)]
pub extern "C" fn output() -> *const u8 {
    BUFFER.with_borrow(|b| b.as_ptr())
}

fn request(op: u32, input: &[u8]) -> Result<Vec<u8>, String> {
    match op {
        0 => {
            let data: Bundle = serde_json::from_slice(input).map_err(|e| e.to_string())?;
            let catalog = data.validate()?;
            CATALOG.set(Some(catalog));
            Ok(b"true".to_vec())
        }
        1 => {
            let f: Filter = serde_json::from_slice(input).map_err(|e| e.to_string())?;
            CATALOG.with_borrow(|c| {
                let c = c.as_ref().ok_or("catalog unavailable")?;
                let keys: Vec<_> = c
                    .index
                    .matches(&f, None, usize::MAX)
                    .into_iter()
                    .map(|h| &h.key)
                    .collect();
                serde_json::to_vec(&keys).map_err(|e| e.to_string())
            })
        }
        2 => {
            let Change {
                record,
                action,
                now,
            } = serde_json::from_slice(input).map_err(|e| e.to_string())?;
            let updated = record.unwrap_or_default().apply(action, now)?;
            serde_json::to_vec(&updated).map_err(|e| e.to_string())
        }
        3 => {
            let record: Record = serde_json::from_slice(input).map_err(|e| e.to_string())?;
            if !record.valid_import() {
                return Err("invalid progress".into());
            }
            serde_json::to_vec(&record).map_err(|e| e.to_string())
        }
        4 => {
            let case = serde_json::from_slice(input).map_err(|e| e.to_string())?;
            serde_json::to_vec(&crate::lab::check(case)).map_err(|e| e.to_string())
        }
        5 => {
            let name: String = serde_json::from_slice(input).map_err(|e| e.to_string())?;
            serde_json::to_vec(&crate::lab::trace(&name)?).map_err(|e| e.to_string())
        }
        _ => Err("invalid op".into()),
    }
}
#[unsafe(no_mangle)]
pub extern "C" fn dispatch(op: u32) -> usize {
    BUFFER.with_borrow_mut(|b| {
        *b = request(op, b)
            .unwrap_or_else(|error| serde_json::json!({"error":error}).to_string().into_bytes());
        b.len()
    })
}
