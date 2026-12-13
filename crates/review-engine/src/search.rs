use crate::{Course, Entity, Key, Kind, KnowledgeUnit, Level, Mastery, Question};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use unicode_normalization::UnicodeNormalization;

#[derive(Debug, Default, Deserialize)]
#[serde(default, deny_unknown_fields)]
pub struct Filter {
    pub q: String,
    pub course: Option<Course>,
    pub entity: Option<Entity>,
    pub chapter: Option<String>,
    pub unit: Option<String>,
    pub tags: Vec<String>,
    pub level: Option<Level>,
    pub kind: Option<Kind>,
    pub mastery: Option<Mastery>,
    pub wrong: Option<bool>,
    pub review: Option<bool>,
}
impl Filter {
    pub fn personal(&self) -> bool {
        self.mastery.is_some() || self.wrong.is_some() || self.review.is_some()
    }
    pub fn valid(&self) -> bool {
        self.q.chars().count() <= 128
            && self.tags.len() <= 12
            && self
                .tags
                .iter()
                .all(|t| !t.trim().is_empty() && t.chars().count() <= 48)
            && (self.course.is_some() || (self.unit.is_none() && self.chapter.is_none()))
    }
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct StudyState {
    pub mastery: Mastery,
    pub wrong: bool,
    pub review: bool,
}
impl Default for StudyState {
    fn default() -> Self {
        Self {
            mastery: Mastery::New,
            wrong: false,
            review: false,
        }
    }
}
pub type Progress = HashMap<Key, StudyState>;

#[derive(Serialize)]
pub struct Hit {
    pub key: Key,
    pub chapter: String,
    pub unit: String,
    pub title: String,
    pub tags: Vec<String>,
    pub kind: Option<Kind>,
    pub level: Option<Level>,
}
struct Document {
    hit: Hit,
    related: Vec<String>,
    text: String,
}
pub struct Index {
    documents: Vec<Document>,
    postings: HashMap<String, Vec<usize>>,
}
fn normalize(text: &str) -> String {
    text.nfkc().collect::<String>().to_lowercase()
}
fn grams(word: &str) -> impl Iterator<Item = String> + '_ {
    word.chars()
        .zip(word.chars().skip(1))
        .map(|(a, b)| format!("{a}{b}"))
}
impl Index {
    pub(crate) fn new(units: &[KnowledgeUnit], questions: &[Question]) -> Self {
        let mut index = Index {
            documents: vec![],
            postings: HashMap::new(),
        };
        let mut by_id = HashMap::new();
        for u in units {
            let m = &u.meta;
            by_id.insert((m.course, &m.id), m);
            let hit = Hit {
                key: Key {
                    course: m.course,
                    entity: Entity::Unit,
                    id: m.id.clone(),
                },
                chapter: m.chapter.clone(),
                unit: m.id.clone(),
                title: m.title.clone(),
                tags: m.tags.clone(),
                kind: None,
                level: None,
            };
            index.add(hit, vec![], &format!("{} {}", u.rule, u.model));
        }
        for q in questions {
            let m = by_id[&(q.course, &q.unit)];
            let mut tags = m.tags.clone();
            for tag in &q.tags {
                if !tags.contains(tag) {
                    tags.push(tag.clone())
                }
            }
            let hit = Hit {
                key: Key {
                    course: q.course,
                    entity: Entity::Question,
                    id: q.id.clone(),
                },
                chapter: m.chapter.clone(),
                unit: q.unit.clone(),
                title: q.title.clone(),
                tags,
                kind: Some(q.kind),
                level: Some(q.level),
            };
            index.add(hit, q.related.clone(), &format!("{} {}", m.title, q.prompt));
        }
        index
    }
    fn add(&mut self, hit: Hit, related: Vec<String>, body: &str) {
        let text = normalize(&format!(
            "{} {} {} {}",
            hit.key.id,
            hit.title,
            hit.tags.join(" "),
            body
        ));
        let tokens: HashSet<_> = grams(&text)
            .chain(text.chars().map(|c| c.to_string()))
            .collect();
        for token in tokens {
            self.postings
                .entry(token)
                .or_default()
                .push(self.documents.len());
        }
        self.documents.push(Document { hit, related, text });
    }
    // Choose the rarest posting, then verify contiguous matches and facets.
    pub fn search<'a>(&'a self, f: &Filter, progress: Option<&Progress>) -> Vec<&'a Hit> {
        self.matches(f, progress, 50)
    }
    pub(crate) fn matches<'a>(
        &'a self,
        f: &Filter,
        progress: Option<&Progress>,
        limit: usize,
    ) -> Vec<&'a Hit> {
        if !f.valid() || (f.personal() && progress.is_none()) {
            return vec![];
        }
        let query = normalize(&f.q);
        let words: Vec<_> = query.split_whitespace().collect();
        let mut smallest: Option<&Vec<usize>> = None;
        for word in &words {
            let single = (word.chars().count() == 1).then(|| word.to_string());
            for token in grams(word).chain(single) {
                let Some(ids) = self.postings.get(&token) else {
                    return vec![];
                };
                if smallest.is_none_or(|s| ids.len() < s.len()) {
                    smallest = Some(ids)
                }
            }
        }
        let count = smallest.map_or(self.documents.len(), Vec::len);
        (0..count)
            .filter_map(|i| {
                let doc = &self.documents[smallest.map_or(i, |s| s[i])];
                let h = &doc.hit;
                if f.course.is_some_and(|v| v != h.key.course)
                    || f.entity.is_some_and(|v| v != h.key.entity)
                    || f.chapter.as_ref().is_some_and(|v| v != &h.chapter)
                    || f.unit
                        .as_ref()
                        .is_some_and(|v| v != &h.unit && !doc.related.contains(v))
                    || f.level.is_some_and(|v| Some(v) != h.level)
                    || f.kind.is_some_and(|v| Some(v) != h.kind)
                    || !f.tags.iter().all(|tag| h.tags.contains(tag))
                    || !words.iter().all(|w| doc.text.contains(w))
                {
                    return None;
                }
                let state = progress
                    .and_then(|s| s.get(&h.key))
                    .copied()
                    .unwrap_or_default();
                if f.mastery.is_some_and(|v| v != state.mastery)
                    || f.wrong.is_some_and(|v| v != state.wrong)
                    || f.review.is_some_and(|v| v != state.review)
                {
                    return None;
                }
                Some(h)
            })
            .take(limit)
            .collect()
    }
}
