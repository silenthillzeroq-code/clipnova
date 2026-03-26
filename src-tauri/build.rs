use std::env;
use std::fs;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("manifest dir"));
    let sidecar_manifest = manifest_dir
        .join("sidecar")
        .join("clipnova-ai-worker")
        .join("Cargo.toml");

    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir.join("tauri.conf.json").display()
    );
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir.join("icons").join("icon.ico").display()
    );
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir.join("icons").join("icon.icns").display()
    );
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir.join("icons").join("icon.png").display()
    );
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir.join("icons").join("32x32.png").display()
    );
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir.join("icons").join("128x128.png").display()
    );
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir.join("icons").join("128x128@2x.png").display()
    );
    println!("cargo:rerun-if-changed={}", sidecar_manifest.display());
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir
            .join("sidecar")
            .join("clipnova-ai-worker")
            .join("src")
            .display()
    );
    println!(
        "cargo:rerun-if-changed={}",
        manifest_dir
            .join("crates")
            .join("local-ai-protocol")
            .join("src")
            .display()
    );

    if env::var_os("CLIPNOVA_SKIP_SIDECAR_BUILD").is_none() {
        build_sidecar(&manifest_dir, &sidecar_manifest);
    }

    tauri_build::build()
}

fn build_sidecar(manifest_dir: &PathBuf, sidecar_manifest: &PathBuf) {
    let profile = env::var("PROFILE").unwrap_or_else(|_| "debug".to_string());
    let target = env::var("TARGET").expect("cargo target triple");
    let exe_suffix = env::consts::EXE_SUFFIX;
    let binary_name = format!("clipnova-ai-worker{}", exe_suffix);
    let dev_target_dir = env::temp_dir()
        .join("clipnova-sidecar-target")
        .join(target.replace('-', "_"));
    println!(
        "cargo:rustc-env=CLIPNOVA_SIDECAR_DEV_TARGET={}",
        dev_target_dir.display()
    );

    let mut command = Command::new("cargo");
    command
        .arg("build")
        .arg("--manifest-path")
        .arg(sidecar_manifest);
    if profile == "release" {
        command.arg("--release");
    } else {
        command.env("CARGO_TARGET_DIR", &dev_target_dir);
    }

    let status = command.status().expect("failed to spawn sidecar build");
    if !status.success() {
        panic!("clipnova-ai-worker build failed");
    }

    let built_binary = if profile == "release" {
        manifest_dir
            .join("sidecar")
            .join("clipnova-ai-worker")
            .join("target")
            .join(&profile)
            .join(&binary_name)
    } else {
        dev_target_dir.join(&profile).join(&binary_name)
    };

    if profile == "release" {
        let binaries_dir = manifest_dir.join("binaries");
        fs::create_dir_all(&binaries_dir).expect("failed to create binaries dir");

        let packaged_name = format!("clipnova-ai-worker-{}{}", target, exe_suffix);
        let packaged_path = binaries_dir.join(packaged_name);
        fs::copy(&built_binary, &packaged_path).expect("failed to copy sidecar binary");
    }
}
