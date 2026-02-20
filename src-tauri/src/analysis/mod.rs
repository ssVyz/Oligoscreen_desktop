//! Analysis engine for oligonucleotide screening
//!
//! This module provides the core analysis functionality for screening
//! DNA sequences using pairwise alignment to find suitable primer sites.

#![allow(dead_code)]

mod types;
mod iupac;
mod fasta;
mod analyzer;
mod pairwise;
mod screener;

pub use types::*;
pub use fasta::*;
pub use screener::*;

// Re-exported for tests and potential external use
#[allow(unused_imports)]
pub use iupac::*;
#[allow(unused_imports)]
pub use analyzer::*;
#[allow(unused_imports)]
pub use pairwise::*;
