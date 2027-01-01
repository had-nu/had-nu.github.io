# Forensic Workbench — local CLI profile (optional)

This is the P3 alternative to embedding TERMINUS. The browser workbench does not run Linux, upload artifacts, or depend on Docker. This separate image runs on your own Linux computer.

## Build and use

Download the Dockerfile and wrapper from the repository. Review them before running them.

```sh
docker build --platform linux/amd64 --tag forensic-workbench:1.0-alpine .
mkdir -p evidence work
sh run.sh evidence work
```

Choose only the evidence directory you intend to examine. The wrapper mounts it read-only at `/evidence` and mounts a separate output directory at `/work`. It disables container network access, drops capabilities, prevents privilege escalation, uses a read-only root filesystem, sets CPU/memory/PID limits, and runs as the invoking non-root user. Temporary files in /tmp are disposable; outputs in /work are not. The wrapper does not run evidence automatically. Do not execute untrusted binaries, macros or scripts. Containers are not a complete malware sandbox; use a dedicated isolated environment when handling potentially malicious files.

Example, with a synthetic file:

```sh
file /evidence/sample.bin
sha256sum /evidence/sample.bin
xxd -g 1 -l 128 /evidence/sample.bin
strings /evidence/sample.bin
exiftool /evidence/sample.bin
```

Inspect the installed package manifest at `/usr/local/share/forensic-workbench/packages.txt`. Tools include file, xxd, strings (binutils), sha256sum, cmp, base64, ExifTool, 7-Zip, unzip, jq and OpenSSL. The package versions and the base image digest are pinned for the tested x86_64 recipe; Alpine stable repository updates may remove an exact package version, in which case the build intentionally fails rather than silently changing the selected packages. The package manifest captures resolved transitive dependencies. No claim is made of bit-for-bit reproducible package layers. zsteg is not included: it was not present in the inspected Alpine package indices and would require a separately reviewed Ruby gem dependency.

The base manifest is multi-architecture but only x86_64 package versions were checked. Other architectures and Podman compatibility require separate validation. The image is optional and is never hosted as a live service.

## Verification and optional prebuilt image

The official x86_64 base layer digest and Alpine package signatures were verified. All listed CLI tools were installed and tested with synthetic files in that base filesystem using an unprivileged user namespace. `packages-tested.txt` and `apks-tested.sha256` record the exact test environment. Docker runtime isolation is tested separately by the GitHub Actions workflow when available.

The workflow builds an amd64 image, runs synthetic isolation checks, then publishes a temporary image archive under its run artifacts (14-day retention). To use a successful run's archive, download and extract the artifact, verify `SHA256SUMS`, then load it:

```sh
sha256sum -c SHA256SUMS
docker load -i forensic-workbench-alpine-amd64.tar.gz
sh run.sh evidence work
```

If no artifact is available, use the local build above. Build-time package downloads require network access; the resulting runtime does not.
