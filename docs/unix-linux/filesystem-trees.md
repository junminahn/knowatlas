# Unix and Linux filesystem trees

Every Unix-like system presents one rooted tree: a single root directory (`/`) from which every file, device, and filesystem is reachable by a **pathname** — a slash-separated sequence of names such as `/etc/nginx/nginx.conf`. That tree is a contract. Operating-system components, package managers, and services agree on where programs live, where this host's configuration lives, where state that changes while running lives, and where people and served data live, so an administrator (or a script) can find them without knowing which disk or network share actually holds them. The names recur across Linux distributions, BSD systems, macOS, and illumos because they solve the same problems — but each family bends the layout where its own model differs, and the differences are exactly where portable scripts and deployments break.

*Audience: engineers deploying, packaging, or debugging services across Linux distributions, BSD systems, macOS, containers, and minimal images. Assumes: basic shell pathname and permission vocabulary; certificate and key file placement is developed in [Certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md).*

Test yourself: [take a quiz on this guide](/quiz?guide=unix-linux/filesystem-trees).

Status — reviewed December 2026

Layouts evolve. The Filesystem Hierarchy Standard (FHS) 3.0 (2015) is still the reference Linux distributions describe themselves against, but mainstream Linux now commonly installs a merged `/usr` (below), and individual families keep moving details. Treat every specific below as “verify on the target system,” not as a guarantee: the durable skill is classifying a path by purpose and resolving what the tree actually contains before relying on it.

## One tree, grafted mounts[​](#one-tree-grafted-mounts "Direct link to One tree, grafted mounts")

A **mount point** is a directory onto which a separate filesystem is grafted: the kernel resolves pathnames through it onto that filesystem's contents transparently. `/usr` may be the same disk as `/` or a separate, even read-only or network-shared, filesystem; `/home` may be a local disk or an automounted share. The pathname a program uses does not change — only the storage behind that branch does. Inspecting which filesystem backs a branch is a `df` or `mount` question (see [Inspect the tree you are on](#inspect-the-tree-you-are-on)), not a naming question.

The tree holds more than regular files and directories (a directory is itself a file whose contents map names to objects). Device files under `/dev` let programs open hardware and pseudo-devices (such as `/dev/null`, which discards written data and returns end-of-file on reading) with ordinary file operations, and **virtual filesystems** present kernel state as files: `/proc` exposes processes, `/sys` exposes kernel and device objects. A **symbolic link** (symlink) is a pathname whose content is another pathname: following it redirects resolution, so `/bin -> usr/bin` makes both names reach the same directory. Symlinks are how families keep familiar names while changing what lives underneath — expect the top level of any system to be partly links, and resolve them before deciding what a path physically is.

The mounted tree serving as `/` for boot is the **root filesystem** (rootfs). Everything below is about how that one tree is organized — and, later, how isolation mechanisms hand a process a different tree altogether.

## Read paths by lifetime and sharing[​](#read-paths-by-lifetime-and-sharing "Direct link to Read paths by lifetime and sharing")

The FHS organizes the Linux tree with two questions (its rationale classifies every path by both):

* **Static or variable?** Static files do not change during normal operation (programs, configuration). Variable files change by design (logs, caches, databases in use).
* **Shareable or host-specific?** Shareable files can be identical across hosts and served read-only. Host-specific files encode this machine's identity and must never be copied blindly to another (a host's private SSH keys under `/etc/ssh` are the classic example).

Classify a path by whether it changes and whether it can be shared — the branch follows from those two answers.

The four combinations map directly: `/usr` and `/opt` are static and shareable; `/etc` and `/boot` are static and host-specific; most of `/var` (`/var/lib`, `/var/log`) is variable and host-specific, with a few shareable exceptions such as mail spool; `/run` is variable, host-specific, and transient (cleared at reboot). The consequences are operational, not cosmetic. Static-and-shareable branches (`/usr`) can be mounted read-only, shared across a fleet, or shipped as one image. Variable branches (`/var`) grow, so they belong on separately sized and monitored storage, are backed up by different rules than programs, and are excluded from system images. Runtime branches (`/run`) are cleared at reboot and must never hold the only copy of anything. When a family disagrees with the FHS layout, it is almost always re-answering one of these two questions — BSD moves third-party software, NixOS makes static files immutable per-package — rather than renaming directories arbitrarily.

## The canonical Linux tree[​](#the-canonical-linux-tree "Direct link to The canonical Linux tree")

The FHS (Version 3.0) specifies the Linux layout. Its required root directories, plus the universally conventional `/home`, `/proc`, and `/sys`, at schematic depth:

```
/                           single root of the whole namespace

├── bin -> usr/bin          essential commands (merged-/usr symlink on many systems)

├── boot/                   bootloader files, kernels, and the boot archive

├── dev/                    device files

├── etc/                    this host's configuration

├── home/                   users' home directories

├── lib -> usr/lib          essential libraries (merged-/usr symlink)

├── media/                  mount points for removable media

├── mnt/                    temporary mount point for administrators

├── opt/                    add-on application packages

├── proc/                   process information (virtual filesystem)

├── root/                   the root user's home directory

├── run/                    this-boot runtime state

├── sbin -> usr/sbin        essential administration commands (merged-/usr symlink)

├── srv/                    data served by this host's services

├── sys/                    kernel and device objects (virtual filesystem)

├── tmp/                    short-lived temporary files

├── usr/

│   ├── bin/                most user commands

│   ├── lib/                libraries, including per-package and per-architecture subdirs

│   ├── libexec/            helpers run by other programs, not directly by users

│   ├── local/              administrator-local hierarchy, same internal shape as /usr

│   ├── sbin/               administration commands

│   └── share/              architecture-independent data and documentation

└── var/

    ├── cache/              regenerable cache data

    ├── lib/                persistent per-package state

    ├── local/              variable data for /usr/local

    ├── lock/               lock files (legacy; /run/lock on many systems)

    ├── log/                logs

    ├── opt/                 variable data for /opt

    ├── run -> /run          legacy link on many systems

    ├── spool/              queued work awaiting processing (mail, printing, jobs)

    └── tmp/                temporary files kept across reboots
```

### /usr, /etc, and /var do the heavy lifting[​](#usr-etc-and-var-do-the-heavy-lifting "Direct link to /usr, /etc, and /var do the heavy lifting")

`/bin`, `/sbin`, and `/lib` historically held only the commands and libraries needed early in boot and recovery, with everything else in the secondary `/usr` hierarchy (`/usr/bin`, `/usr/sbin`, `/usr/lib`, `/usr/libexec`, `/usr/share`, optionally `/usr/include` headers and `/usr/src` source). `/usr` is specified as shareable and read-only at runtime, with the package manager writing into it at install and upgrade time; `/usr/local` repeats the same internal shape as a hierarchy the local administrator controls, empty after a distribution install, where distributions keep their own packages out so locally built software survives upgrades — locally built software keeps its configuration in the matching local branch, `/usr/local/etc`. `/etc` holds this host's static configuration as text (the FHS forbids binaries there), preferably in per-service subdirectories such as `/etc/<service>/`. `/boot` holds bootloader configuration and the kernels plus the **initial RAM filesystem** (initramfs) — a compressed archive loaded into memory at boot that carries the early tools needed to mount the real root filesystem.

`/var` is where the variable half of the contract lives, split by what recovery means for each kind:

| Subtree                 | Holds                                                                 | Handling                                                 |
| ----------------------- | --------------------------------------------------------------------- | -------------------------------------------------------- |
| `/var/lib`              | persistent state: package-manager databases, service data             | back up; never hand-edit as configuration                |
| `/var/log`              | logs                                                                  | rotate and size-limit; growth here fills disks           |
| `/var/cache`            | data a program can regenerate (package archives, font and man caches) | deletable without data loss; often excluded from backups |
| `/var/spool`            | queued work waiting for a consumer (mail, print jobs)                 | treat as in-flight data, not history                     |
| `/var/tmp`              | temporary files kept across reboots (unlike `/tmp`)                   | still temporary; may be aged out by policy               |
| `/var/lock`, `/var/run` | lock and runtime-state files                                          | legacy links to `/run/lock` and `/run` on many systems   |

`/run` (usually a memory-backed **tmpfs** — a filesystem held in RAM) carries this-boot state: process-id files, sockets for local services, and per-user directories (`/run/user/<user-id>` on systemd-based systems). `/tmp` is the shared, world-writable scratch space whose contents must never be relied on past a reboot. `/home` holds login users' home directories, `/root` is the root user's home (kept on the root filesystem so it is reachable when little else is mounted), `/srv` is for data this host's services publish (web roots are the canonical example), `/opt` holds self-contained add-on packages, and `/media`/`/mnt` are reserved mount points for removable media and administrator-chosen temporary mounts.

### Merged /usr on modern Linux[​](#merged-usr-on-modern-linux "Direct link to Merged /usr on modern Linux")

The split between `/` and `/usr` existed because `/usr` sat on a separate, slower disk that was mounted after the system had booted far enough to mount it — so `/bin`, `/sbin`, and `/lib` duplicated enough of its contents to perform the mount. On modern Linux the initramfs performs that early mounting, the duplication criteria blurred until tools were needed on both sides, and distributions merged the hierarchies: contents move into `/usr/bin`, `/usr/sbin`, and `/usr/lib` (plus `/usr/lib64` where the architecture uses it), and the top-level names become symlinks (`/bin -> usr/bin`, `/sbin -> usr/sbin`, `/lib -> usr/lib`). Fedora did this in release 17 (2012), Debian's bookworm release onward supports only the merged layout, and Arch Linux goes one step further by linking `/sbin` and `/usr/sbin` to `/usr/bin` as well; Fedora 42 similarly unified `/usr/sbin` into `/usr/bin`. The practical effect is that `/bin/<tool>` and `/usr/bin/<tool>` reach the same file, and whether `/sbin` is a directory or a link tells you which generation of layout a host has. Scripts that hard-code either location, or that assume `/sbin` holds a distinct rescue set, are the breakage; resolving the link on the target is the fix.

## Inspect the tree you are on[​](#inspect-the-tree-you-are-on "Direct link to Inspect the tree you are on")

Do not guess a target system's layout from the family name — read it. From any working directory, with no privileges needed, on a Linux host (verified on Ubuntu 24.04, December 2026; exact lines vary elsewhere, which is the point):

```
ls -ld / /bin /sbin /lib /etc /usr /var /var/run

readlink /bin /var/run

df -h / /usr /var /tmp
```

`ls -ld` shows each top-level entry's type: on the verification host `/bin`, `/sbin`, and `/lib` print as `l…` links with `-> usr/…` targets and `/var/run` prints `-> /run`, while `/etc`, `/usr`, and `/var` are real directories — the merged-layout fingerprint. `readlink` prints a link's target pathname (`usr/bin`, `/run`) and prints nothing for a non-link, distinguishing a symlink from a directory of the same name. `df -h` reports which filesystem backs each pathname: identical `Filesystem` entries for `/`, `/usr`, and `/var` mean one filesystem serves all three on this host, while differing entries reveal separately mounted branches whose sizing and backup rules differ. The same three questions — what type is this entry, where does it point, what backs it — answer most layout surprises on BSD and macOS too, using the same commands with different answers.

## Linux distributions diverge below the root[​](#linux-distributions-diverge-below-the-root "Direct link to Linux distributions diverge below the root")

Mainstream distributions share the root shape; they diverge in **who owns which subtree** and in the per-service and package-database details. “Linux” at the top level is therefore a reliable statement about `/etc`, `/usr`, and `/var` existing, and an unreliable one about anything deeper.

| Family          | Tree identity                                                                                    | Configuration and package state live in                                                                                                                                   | Do not assume                                                                                                                                                                                                      |
| --------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Debian / Ubuntu | FHS with merged `/usr` (Debian bookworm onward); Ubuntu may add `/snap` mounts for snap packages | `/etc/apt` for apt; installed-package database in `/var/lib/dpkg`; package-list cache in `/var/lib/apt/lists`                                                             | that `/usr/local` holds distribution packages (it does not), or that snaps exist on Debian                                                                                                                         |
| Fedora / RHEL   | FHS with merged `/usr`; multi-architecture libraries under `/usr/lib64`                          | `/etc/dnf` and `/etc/dnf/repos.d`; rpm package database in `/var/lib/rpm`                                                                                                 | that permissions are the whole access story — Security-Enhanced Linux (SELinux) labels on the same paths add a second check the tree listing does not show                                                         |
| Arch Linux      | FHS pushed to one binary directory: `/bin`, `/sbin`, and `/usr/sbin` all link to `/usr/bin`      | `/etc/pacman.conf`; package database in `/var/lib/pacman` (one directory per package under `local/`); download cache in `/var/cache/pacman/pkg`                           | that `/usr/sbin` is a distinct directory, or that `/usr/local` is populated by default (it starts empty)                                                                                                           |
| Alpine Linux    | FHS-close, deliberately minimal (the base image is a few megabytes)                              | Alpine Package Keeper (apk) configuration in `/etc/apk` (`world`, `repositories`, signing keys); installed database at `/lib/apk/db/installed`; cache in `/var/cache/apk` | that every familiar command is a standalone binary — most are links to the single BusyBox multi-call binary — or that glibc-compiled binaries run (Alpine's C library is musl instead of the GNU C library, glibc) |

Two members break the pattern itself rather than rearranging details.

### Store layout and minimal images: when there is no /usr[​](#store-layout-and-minimal-images-when-there-is-no-usr "Direct link to Store layout and minimal images: when there is no /usr")

NixOS replaces the shared-convention layout with **immutable store directories**: each package build lands at `/nix/store/<hash>-<name>-<version>`, where the hash is computed from everything that went into the build (sources, flags, dependencies), files are never overwritten in place, and a changed build is a new directory — so several versions coexist, and rollback is repointing a link. There is no shared global binary/lib directory to collide in; instead a **profile** — a symlink tree assembling packages into the conventional shape — is pointed at by paths such as `/run/current-system` (the system-wide profile), and most entries under `/etc` are symlinks to generated files in the store. Configuration is therefore declarative: you edit a system description such as `/etc/nixos/configuration.nix`, rebuild, and switch; hand-edits under generated `/etc` are replaced on the next switch. Only compatibility stubs such as `/bin/sh` and `/usr/bin/env` survive at the top level, and `/var` remains the mutable remainder (service state, home directories) that no generation manages. Software that hard-codes FHS locations — an interpreter path, a dynamic-linker path under `/lib`, a plugin directory under `/usr/lib` — fails here not because NixOS is non-Unix but because its static tree is assembled per profile instead of shared per host. Packages are rebuilt by Nix to match, not adapted at runtime.

Container and minimal images draw the opposite lesson from the same fact: the rootfs is an artifact assembled for one application, not a general-purpose host layout. A scratch image starts with no files at all (the application binary and whatever it needs are the whole tree); a distroless-style image keeps `/usr` libraries but no shell or package manager; a small Alpine image is a conventional FHS tree with most optional branches absent and no `/home` contents. Directories that must outlive the container — service state, logs worth keeping, generated configuration — are **volumes**: directories backed outside the image rootfs, mounted into the tree at a path the application declares. Porting between a host layout and an image layout is thus a mapping exercise (which branch becomes a volume, which becomes baked into the image), not a copying exercise.

## Other Unix families[​](#other-unix-families "Direct link to Other Unix families")

The BSD systems, macOS, and illumos share the single-tree model and most of the vocabulary, and each documents its layout in its own `hier(7)` manual page (the layout page in section 7 of the manual). The FHS itself is scoped to Linux; the others diverge where their models differ.

### BSD: third-party software lives in /usr/local[​](#bsd-third-party-software-lives-in-usrlocal "Direct link to BSD: third-party software lives in /usr/local")

FreeBSD is the reference case (OpenBSD and NetBSD share the BSD shape with their own details). The base system occupies `/bin`, `/sbin`, `/usr/bin`, and `/usr/sbin` as real directories — no merged-`/usr` symlinks — with `/libexec` holding critical helpers for the essential commands, `/rescue` holding statically linked recovery copies of the essential tools, `/boot` (including `/boot/kernel` for kernel modules) holding boot code, `/compat` holding support for running other systems' binaries (the Linux compatibility layer's home), and `/proc` (procfs, the process-information filesystem) present but optional and not mounted by default everywhere. The defining divergence from Linux is ownership of `/usr/local`: on BSD it is the primary hierarchy for **all** third-party software installed by the package tool (`pkg`) or built by the ports framework — packages place binaries in `/usr/local/bin`, libraries in `/usr/local/lib`, and, critically for anyone porting configuration paths, configuration in `/usr/local/etc`, while the base system's own configuration stays in `/etc` (with vendor defaults under `/etc/defaults`, overridden in files such as `/etc/rc.conf`). A script that assumes Linux ownership and looks for a service's configuration under `/etc/<service>` will miss the BSD-installed copy entirely. `/var/db` holds generated system databases (the package database among them), `/usr/src` optionally holds base-system source, `/usr/ports` the ports collection, and `/usr/obj` build output. A **jail** — FreeBSD's isolation mechanism — roots each confined environment at its own subtree, an early instance of the re-rooted trees described below.

### macOS: a sealed system volume under a familiar tree[​](#macos-a-sealed-system-volume-under-a-familiar-tree "Direct link to macOS: a sealed system volume under a familiar tree")

macOS (the Darwin system under the graphical interface) keeps the BSD-derived names but grafts two vendor additions on top, so the top level reads Unix and Apple at once:

```
/System            the operating system itself, sealed read-only

/System/Library    Apple-supplied frameworks, services, and applications

/Applications      installed applications for all users (on the Data volume)

/Library           machine-wide support files, preferences, fonts, daemons

/Users/<name>/     home directories; ~/Library holds per-user app data and preferences

/private/etc      real /etc (the root-level /etc is a symlink to it)

/private/var      real /var: logs, system databases, per-user temporary data

/private/tmp      real /tmp (root-level /tmp and /var are symlinks into /private)

/usr               system Unix tools; read-only except /usr/local

/Volumes/         mount points for disks, disk images, and network shares
```

Since macOS Catalina the operating system lives on a separate **sealed system volume** and user data on a **Data volume**; the two present as one tree because **firmlinks** — kernel-resolved mappings between directories on different volumes, invisible in listings — stitch them (so `/Applications` is a real-looking directory whose contents live on the Data volume). **System Integrity Protection** (SIP) additionally forbids even the root user from modifying `/System`, `/bin`, `/sbin`, and `/usr` other than `/usr/local`, regardless of ordinary permissions. Graphical applications are `.app` **bundles** — directory trees the system treats as single applications — installed under `/Applications` or `/System/Applications`, and much service configuration lives as structured preference files under `/Library/Preferences` (machine-wide) and `~/Library/Preferences` (per-user) rather than text under `/etc`. Local users' homes are under `/Users/<name>` (there is no local `/root`; root's home is `/var/root`), and `/home` is an automounter entry point for network homes rather than the local home root. Locally installed Unix software conventionally lands in `/usr/local` on Intel Macs and in `/opt/homebrew` on Apple-silicon Macs (the Homebrew package manager's prefix) — a third answer to “where does third-party software go,” created by the same read-only constraint that sealed `/usr`. Tools installed under `/usr/local` conventionally keep configuration in `/usr/local/etc`, mirroring `/etc` inside the local hierarchy, just as distribution Linux tools do.

### Solaris and illumos: bundled-only /usr and zones[​](#solaris-and-illumos-bundled-only-usr-and-zones "Direct link to Solaris and illumos: bundled-only /usr and zones")

Solaris and its open-source descendant illumos (the basis of SmartOS and OmniOS) follow the System V layout, documented in `filesystem(7)`. `/usr` is exclusively for software bundled with the operating system; add-on and application software installs under `/opt`, the manual recommending `/opt/local` (linked from `/usr/local` if that name is wanted) for machine-local additions — the opposite ownership rule from BSD's `/usr/local`. Configuration mirrors the split: bundled configuration in `/etc`, add-on configuration in `/etc/opt/<package>`, and variable data for add-ons in `/var/opt/<package>`. Loadable kernel modules live in `/kernel` and `/platform`; `/export` is the default root of the shared filesystem tree; `/var/adm` holds system logs (including the traditional `/var/adm/messages`), and `/var/crash` kernel crash dumps. Service management (**Service Management Facility**, SMF) has its own topography: service manifests (the declarative descriptions of services) in `/var/svc/manifest` with site-local additions in `/var/svc/manifest/site`, the compiled service repository in `/etc/svc`, and one log per service instance in `/var/svc/log`. Finally, a **zone** is an isolated environment confined to its own subtree — its root directory sits under a zone path in the **global zone**, the host-wide environment that administers all zones — so one host presents several re-rooted trees side by side.

## Compare by purpose, not by prefix[​](#compare-by-purpose-not-by-prefix "Direct link to Compare by purpose, not by prefix")

Read across a row, not down a column of similar names — the same purpose is the stable concept; each family's chosen path is the variable part.

| Purpose              | Linux (FHS)                                           | FreeBSD                                                              | macOS                                                    | illumos / Solaris                              |
| -------------------- | ----------------------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------- |
| Programs & libraries | `/usr/bin`, `/usr/lib`, `/usr/share`                  | `/usr/bin`, `/usr/lib`, `/usr/share`; `/libexec`                     | `/usr/bin`, `/usr/lib`; frameworks in `/System/Library`  | `/usr/bin`, `/usr/lib` (bundled software only) |
| Third-party software | distribution packages in `/usr`; `/opt`, `/usr/local` | `/usr/local` (ports and `pkg`)                                       | `/Applications` bundles; `/usr/local` or `/opt/homebrew` | `/opt`                                         |
| System configuration | `/etc`                                                | `/etc`, defaults in `/etc/defaults`                                  | `/etc` → `/private/etc`; `/Library/Preferences`          | `/etc`                                         |
| Add-on configuration | `/etc/<package>`                                      | `/usr/local/etc`                                                     | `/Library/Preferences`, `~/Library/Preferences`          | `/etc/opt/<package>`                           |
| Persistent state     | `/var/lib/<package>`                                  | `/var/db/<package>`                                                  | `/private/var/db`; per-user data in `~/Library`          | `/var/<package>`, `/var/opt/<package>`         |
| Logs                 | `/var/log`                                            | `/var/log`                                                           | `/private/var/log`, `/Library/Logs`                      | `/var/adm`, `/var/svc/log`                     |
| Runtime & temporary  | `/run`, `/tmp`                                        | `/var/run`, `/tmp`                                                   | `$TMPDIR`, `/tmp` → `/private/tmp`                       | `/tmp` (memory-backed); zone-local `/var`      |
| Homes                | `/home/<user>`, `/root`                               | `/home/<user>`, `/root`                                              | `/Users/<user>`, `/var/root`                             | `/home/<user>`, `/root` (global zone)          |
| Virtual & devices    | `/proc`, `/sys`, `/dev`                               | `/dev` (devfs, a kernel-managed device filesystem); `/proc` optional | `/dev`; no `/proc`                                       | `/proc`, `/system`, `/dev`, `/devices`         |

## Trees inside trees[​](#trees-inside-trees "Direct link to Trees inside trees")

Isolation mechanisms re-root the same tree shape rather than inventing new layouts, which is why pathnames mislead until resolved:

* **chroot** (change root) confines a process so its `/` is a chosen subtree; BSD **jails**, illumos **zones**, and Linux container root filesystems all work this way at increasing levels of isolation. Inside, the program sees a complete familiar tree; outside, that tree is one branch of the host's (`/jails/<name>`, a zone path, a container's storage directory).
* **Profiles and symlink farms** (Nix, merged `/usr`) assemble one apparent tree from many real locations: the profile directory contains links into immutable store directories, so two names can resolve to one file and one apparent directory can gather links from dozens of packages.
* **Firmlinks** (macOS) do the same across volumes without a symlink ever appearing in a listing.
* **Mounts** graft any filesystem — local disk, network share, tmpfs — at any branch, so the storage behind `/var` on one host may be shared, replicated, or ephemeral on another with no pathname change.

The operational rule follows: a pathname is a *resolved view*, not a physical location. Before copying, backing up, deduplicating, or reasoning about what survives a restart, resolve the links and mounts on the target (the `ls -ld` / `readlink` / `df` questions above) — otherwise you back up a symlink farm's shadow, deduplicate two names for one file, or trust a tmpfs directory to persist.

## Failure modes when a path is assumed[​](#failure-modes-when-a-path-is-assumed "Direct link to Failure modes when a path is assumed")

* **Hard-coded command locations.** Scripts assuming `/bin/<tool>` is a distinct directory, `/sbin` holds rescue-only binaries, or a tool lives in `/usr/local/bin` break on merged-`/usr`, Arch-style unification, musl/BusyBox images, and NixOS alike. Resolve on the target; configure tool paths where the platform offers it.
* **Writing into static branches.** State or logs appended under `/usr` or `/etc` fail on read-only mounts, are discarded with the image, or are overwritten by the next package upgrade or NixOS switch. Variable data belongs in the family's variable branch (`/var/lib`, `/var/db`, `~/Library`, a declared volume) — the comparison table's row, not a familiar prefix.
* **Trusting `/tmp` and `/run` to persist, or `/var/tmp` to be cleaned promptly.** Runtime state is cleared, sized small, or made private per service; anything needed after a restart belongs under persistent state.
* **Confusing cache with state.** Deleting `/var/cache` should cost recomputation, not data; conversely, treating a cache directory as backed-up state loses it in the first cleanup. The FHS split exists so each subtree gets the right retention.
* **Assuming `/usr/local` means “unmanaged local builds.”** True on Linux; inverted on BSD, where `/usr/local` is where the package tool put everything; on illumos the recommended home is `/opt/local` (with `/usr/local` a link you create yourself); and on macOS `/usr` is sealed read-only except for the `/usr/local` exception.
* **Serving or storing from homes.** Web content under a login user's home (`/home/<user>`, `/Users/<user>`) inherits that account's lifecycle and backup policy; service data belongs in the family's served/state branches (`/srv` is FHS's name for it, but distribution web defaults commonly use `/var/www`).
* **Ignoring labels and mounts behind identical paths.** SELinux-labelled trees, per-service private `/tmp`, and namespaces make the same pathname resolve differently per process or host. Verify effective access and backing storage on the target, not from the name.

## Port a service in this order[​](#port-a-service-in-this-order "Direct link to Port a service in this order")

1. **Classify every file the service touches:** program and libraries, configuration, persistent state, regenerable cache, logs, runtime files (sockets, pid files), temporary files, served data, secrets. The classification — not the source host's paths — is what ports.
2. **Map each class to the target family's branch** using the comparison table (Linux `/var/lib/<service>` and `/etc/<service>`; FreeBSD `/usr/local/etc` for the package-installed copy; `/var/opt/<package>` on illumos; a NixOS module option or a declared volume in an image).
3. **Make the mapped paths configurable**, defaulting to the target family's convention, so the next port is a configuration change rather than a rebuild. Secrets get the strictest branch available and documented permissions (see [Certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) for key and certificate file handling).
4. **Resolve the target tree before first run:** links at the top level, which filesystem backs each branch (`df`), whether configuration locations are generated (NixOS, sealed macOS), and whether runtime directories are private per service.
5. **Test the restart boundary:** stop and restart the host (or container) and confirm state persisted, runtime and temporary files were recreated, caches regenerated, and configuration survived — on the target's layout, not the source's.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Inventory every path the service uses, classified as program, configuration, state, cache, log, runtime, temporary, or served data; record the target branch for each.
* Keep configuration, persistent state, cache, and logs in separate directories so mounting, backup, rotation, and image exclusion treat each correctly.
* Never write runtime state into static branches (`/usr`, `/etc`, image layers); never store the only copy of anything under `/run` or `/tmp`.
* Configure tool and helper locations rather than hard-coding `/bin`, `/sbin`, or `/usr/local` prefixes; verify merged-`/usr` and symlink layout on each target family.
* Place secrets in the branch intended for them with restrictive permissions, independent of the (often public) configuration directory; audit after porting.
* Separate and monitor variable branches by growth (`/var/log`, state, caches): alert on fill rate, not only on absolute size.
* For containers and images, declare which branches are volumes (state, generated configuration, retained logs) and verify the application recreates missing runtime directories inside the image rootfs.
* For declarative systems (NixOS generations, sealed macOS volumes), change configuration only through the system's own mechanism and verify generated links point where expected after a switch or update.
* Re-run the inspect step (`ls -ld`, `readlink`, `df` on the service's branches) after every migration or major upgrade; layouts are conventions, and conventions drift.

## Next[​](#next "Direct link to Next")

* Continue to [Reverse proxies](/docs/networking/reverse-proxies.md) for where a web service's configuration and certificates sit in the request path this layout serves.
* Revisit [Certificate validation and deployment](/docs/cryptography/certificates-and-pki/validation-and-deployment.md) for file placement and permissions when keys and certificates join the tree.
* Revisit [Choosing and operating a traffic architecture](/docs/networking/architecture-selection.md) for placing hosts — each with its own tree — behind the traffic machinery.

## References[​](#references "Direct link to References")

* [Filesystem Hierarchy Standard 3.0 — Linux Foundation](https://refspecs.linuxfoundation.org/FHS_3.0/fhs.html)
* [hier(7) — Linux manual page](https://man7.org/linux/man-pages/man7/hier.7.html)
* [file-hierarchy(7) — systemd manual](https://www.freedesktop.org/software/systemd/man/latest/file-hierarchy.html)
* [The Case for the /usr Merge — systemd](https://systemd.io/THE_CASE_FOR_THE_USR_MERGE)
* [hier(7) — FreeBSD manual](https://www.freebsd.org/cgi/man.cgi?query=hier\&sektion=7\&format=html)
* [File System Basics — Apple Developer Documentation](https://developer.apple.com/library/mac/documentation/FileManagement/Conceptual/FileSystemProgrammingGUide/FileSystemOverview/FileSystemOverview.html)
* [System Integrity Protection Guide: File System Protections — Apple](https://developer.apple.com/library/archive/documentation/Security/Conceptual/System_Integrity_Protection_Guide/FileSystemProtections/FileSystemProtections.html)
* [filesystem(7) — illumos manual](https://illumos.org/man/7/filesystem)
* [zones(7) — illumos manual](https://illumos.org/man/7/zones)
* [How Nix Works — Nix & NixOS](https://nixos.org/guides/how-nix-works)
* [alpine-hier(7) — Alpine Linux baselayout](https://github.com/alpinelinux/aports/blob/master/main/alpine-baselayout/hier.7)
