//! The process-wide state every request shares.

use std::fs::{DirBuilder, Permissions};
use std::os::unix::fs::{DirBuilderExt, PermissionsExt};

use reqwest::redirect::Policy;

use crate::config::Config;
use crate::stores::Stores;

const STORE_DIR_MODE: u32 = 0o700;

pub struct App {
    pub config: Config,
    pub client: reqwest::Client,
    pub stores: Stores,
}

impl App {
    pub fn new(config: Config) -> Result<App, String> {
        prepare_store_dir(&config)?;
        // No timeout and no redirect following: a long reply is the point, and the CLI owns every redirect.
        let client = reqwest::Client::builder()
            .redirect(Policy::none())
            .build()
            .map_err(|error| format!("lean-context: the HTTP client could not be built: {error}"))?;
        let stores = Stores::new(config.store_dir.clone());
        Ok(App { config, client, stores })
    }
}

fn prepare_store_dir(config: &Config) -> Result<(), String> {
    let fail = |error: std::io::Error| format!("lean-context: store dir {}: {error}", config.store_dir.display());
    DirBuilder::new().recursive(true).mode(STORE_DIR_MODE).create(&config.store_dir).map_err(fail)?;
    std::fs::set_permissions(&config.store_dir, Permissions::from_mode(STORE_DIR_MODE)).map_err(fail)
}