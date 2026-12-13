//! Shared course catalog, search and review state for the site and native API.
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[cfg(not(target_arch = "wasm32"))]
pub mod api;
#[cfg(target_arch = "wasm32")]
mod browser;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Bundle {
    pub units: Vec<KnowledgeUnit>,
    pub questions: Vec<Question>,
}
impl Bundle {
    pub fn validate(self) -> Result<Catalog, String> {
        Catalog::build(self.units, self.questions)
    }
}
pub mod lab;
pub mod schedule;
pub mod search;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Course {
    Calculus,
    Linalg,
    C,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Level {
    L1,
    L2,
    L3,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Kind {
    Choice,
    Judge,
    Fill,
    Calculation,
    Proof,
    Trace,
    Debug,
    CodeBlank,
    Short,
    Design,
    Function,
    Coding,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Mastery {
    New,
    Learning,
    Mastered,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Entity {
    Unit,
    Question,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Key {
    pub course: Course,
    pub entity: Entity,
    pub id: String,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct UnitMeta {
    pub schema: u8,
    pub course: Course,
    pub chapter: String,
    pub id: String,
    pub title: String,
    pub prerequisites: Vec<String>,
    pub tags: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct KnowledgeUnit {
    pub meta: UnitMeta,
    pub rule: String,
    pub model: String,
    pub example: String,
    pub reasoning: String,
    pub warning: String,
}

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Explanation {
    pub hint: String,
    pub step: String,
    pub answer: String,
    pub solution: String,
    pub pitfall: String,
}

// Authoring data has no Serialize impl. Public handlers must explicitly project fields.
#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Question {
    pub schema: u8,
    pub course: Course,
    pub id: String,
    pub unit: String,
    pub related: Vec<String>,
    pub title: String,
    pub kind: Kind,
    pub level: Level,
    pub tags: Vec<String>,
    pub source: String,
    pub prompt: String,
    pub options: Vec<String>,
    pub explanation: Explanation,
}

fn slug(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 96
        && id
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'))
}
fn unique(values: &[String]) -> bool {
    let mut seen = HashSet::new();
    values
        .iter()
        .all(|s| !s.trim().is_empty() && seen.insert(s.trim()))
}

impl KnowledgeUnit {
    /// A strict authoring subset: JSON between --- lines, then five reserved HTML
    /// comment lines. Markdown and TeX inside each slot remain lossless source text.
    pub fn parse(md: &str) -> Result<Self, String> {
        let text = md.trim_start_matches('\u{feff}').replace("\r\n", "\n");
        let (front, body) = text
            .strip_prefix("---\n")
            .and_then(|s| s.split_once("\n---\n"))
            .ok_or("missing frontmatter")?;
        let meta: UnitMeta = serde_json::from_str(front).map_err(|e| e.to_string())?;
        let slots = ["rule", "model", "example", "reasoning", "warning"];
        let mut parts: Vec<String> = vec![];
        for line in body.lines() {
            if line.starts_with("<!-- block:") {
                let next = slots.get(parts.len()).ok_or("extra block")?;
                if line != format!("<!-- block:{next} -->") {
                    return Err(format!("{}: expected {next}", meta.id));
                }
                parts.push(String::new());
            } else if let Some(part) = parts.last_mut() {
                part.push_str(line);
                part.push('\n');
            } else if !line.trim().is_empty() {
                return Err("content before rule".into());
            }
        }
        let [rule, model, example, reasoning, warning]: [String; 5] =
            parts.try_into().map_err(|_| "missing block")?;
        Ok(Self {
            meta,
            rule,
            model,
            example,
            reasoning,
            warning,
        })
    }
}

pub struct Catalog {
    pub units: Vec<KnowledgeUnit>,
    pub questions: Vec<Question>,
    pub(crate) index: search::Index,
}

impl Catalog {
    pub fn search(
        &self,
        filter: &search::Filter,
        progress: Option<&search::Progress>,
    ) -> Vec<&search::Hit> {
        self.index.search(filter, progress)
    }

    pub fn build(units: Vec<KnowledgeUnit>, questions: Vec<Question>) -> Result<Self, String> {
        let mut ids = HashMap::new();
        for (i, u) in units.iter().enumerate() {
            let m = &u.meta;
            if m.schema != 1
                || !slug(&m.id)
                || !slug(&m.chapter)
                || m.tags.is_empty()
                || !unique(&m.tags)
                || !unique(&m.prerequisites)
                || [
                    &m.title,
                    &u.rule,
                    &u.model,
                    &u.example,
                    &u.reasoning,
                    &u.warning,
                ]
                .iter()
                .any(|s| s.trim().is_empty())
                || ids.insert((m.course, &m.id), i).is_some()
            {
                return Err(format!("invalid or duplicate unit {}", m.id));
            }
        }
        // Topological check also rejects self-dependencies.
        let mut pending = vec![0; units.len()];
        let mut outgoing = vec![vec![]; units.len()];
        for (i, u) in units.iter().enumerate() {
            for prev in &u.meta.prerequisites {
                let j = *ids
                    .get(&(u.meta.course, prev))
                    .ok_or_else(|| format!("unknown prerequisite {prev}"))?;
                pending[i] += 1;
                outgoing[j].push(i);
            }
        }
        let mut ready: Vec<_> = (0..units.len()).filter(|&i| pending[i] == 0).collect();
        while let Some(i) = ready.pop() {
            for &j in &outgoing[i] {
                pending[j] -= 1;
                if pending[j] == 0 {
                    ready.push(j)
                }
            }
        }
        if pending.iter().any(|n| *n != 0) {
            return Err("prerequisite cycle".into());
        }
        let mut seen = HashSet::new();
        for q in &questions {
            let e = &q.explanation;
            let valid_choices = match q.kind {
                Kind::Choice | Kind::Judge => {
                    let n = q.options.len();
                    (if q.kind == Kind::Judge {
                        n == 2
                    } else {
                        (2..=8).contains(&n)
                    }) && unique(&q.options)
                        && q.options.contains(&e.answer)
                }
                _ => q.options.is_empty(),
            };
            if q.schema != 1
                || !slug(&q.id)
                || !seen.insert((q.course, &q.id))
                || !ids.contains_key(&(q.course, &q.unit))
                || !unique(&q.related)
                || q.related
                    .iter()
                    .any(|r| r == &q.unit || !ids.contains_key(&(q.course, r)))
                || q.tags.is_empty()
                || !unique(&q.tags)
                || !valid_choices
                || [
                    &q.title,
                    &q.source,
                    &q.prompt,
                    &e.hint,
                    &e.step,
                    &e.answer,
                    &e.solution,
                    &e.pitfall,
                ]
                .iter()
                .any(|s| s.trim().is_empty())
            {
                return Err(format!("invalid or duplicate question {}", q.id));
            }
        }
        let index = search::Index::new(&units, &questions);
        Ok(Self {
            units,
            questions,
            index,
        })
    }
}
