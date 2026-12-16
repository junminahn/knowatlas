# Linux distribution family trees

A **Linux distribution** (distro) is a packaged operating system assembled around the Linux kernel: a selection of programs in a **package format** (an archive of files plus metadata, installed and tracked by a package manager — the tool that installs, upgrades, and removes them), a default **init system** (the software that starts and supervises services as the first user-space process lineage), a configuration layout, and a release process. A **family tree** charts how distributions descend from one another: a parent distribution's packages and update channel are the raw material from which a derivative is built, so the derivative inherits much more than its look — its package compatibility, its update cadence (how often frozen releases appear versus continuous updates), and its support horizon all come down the trunk. Reading the tree correctly is therefore an operational skill: it tells you where a system's updates will come from, how long its base will be supported, and which other systems a migration between relatives will be easy or hard.

*Audience: engineers choosing or moving between Linux distributions, and anyone confronted with a “based on …” claim. Assumes: basic shell and package vocabulary; package format, init system, and release cadence are defined where they first matter below.*

Test yourself: [take a quiz on this guide](/quiz?guide=unix-linux/family-trees).

Status — reviewed December 2026

Family trees are living documents: derivatives are renamed, rebased, or discontinued, and a distribution's parent can die or change role (the CentOS case below). This guide places the major surviving lineages and the relationships between them; verify a specific distribution's current base and support status in its own documentation before relying on it.

## What a family tree claims[​](#what-a-family-tree-claims "Direct link to What a family tree claims")

Five relationships account for nearly every “based on” claim, and they differ in what actually flows down the branch:

* **Independent trunk.** A distribution that builds its own base: its own package format or source recipes (build instructions plus dependency metadata), repositories, release process, and governance. Debian, Arch, Slackware, and Gentoo are independent trunks; small systems such as Void Linux and Alpine are trunks too — trunk status is about descent, not size or popularity. A derivative large enough that other systems branch from it (Ubuntu, below) is a **subtree root**, not a trunk: it roots a subtree while itself descending from a parent.
* **Derivative.** Built directly from a parent's packages or sources, inheriting the parent's package format and update channel. Ubuntu is a Debian derivative; Zorin OS is an Ubuntu derivative. A derivative typically re-skins defaults and adds its own packages, but its binaries and security updates remain the parent's.
* **Fork.** A copy of a parent's codebase or package set that diverges under its own maintenance — Devuan forked Debian to change the init system; Funtoo forked Gentoo. The moment of copying is the **fork point**; after it, the two sides' packages are no longer interchangeable even though they began identical.
* **Compatible clone (rebuild).** Rebuilt from a parent's published sources with compatibility as the explicit goal, under a different name and support model: Rocky Linux and AlmaLinux rebuild Red Hat Enterprise Linux (RHEL) sources. A clone sits beside its source product, not underneath it as a derivative.
* **Inspired-by.** Shares design ideas or tooling patterns without package descent: Arch took inspiration from CRUX's simplicity but consumes no CRUX packages. Inspiration leaves no inheritance — nothing flows down this branch except ideas.

Two inherited properties matter most in practice. A **point release** freezes a branch at intervals (Debian stable, Ubuntu Long Term Support (LTS) releases, supported for years with fixes only), while a **rolling release** updates continuously with no frozen branch (Arch) — a derivative inherits its parent's cadence unless it deliberately re-bases. And the tree is about **packages**: a distribution's branch is determined by whose repositories its default software comes from, not by its logo or desktop environment.

A derivative inherits its parent's packages and release cadence, so its place in the tree is set by lineage, not by brand or desktop.

## Variants along independent axes[​](#variants-along-independent-axes "Direct link to Variants along independent axes")

Tree position is only one axis of variation. Two distributions on the same branch can still differ materially along axes that have nothing to do with descent — and small changes on these axes (a different desktop, a slower cadence) are exactly what derivative editions are made of:

| Axis             | Variants                                                      | Examples                                                                                                                                                                    |
| ---------------- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Release model    | frozen point releases vs continuously rolling updates         | Debian stable and Ubuntu LTS (point) vs Arch (rolling); Manjaro slows Arch's cadence                                                                                        |
| Package model    | prebuilt binary packages vs source recipes vs immutable store | `.deb`/RPM/`pacman` binaries vs Gentoo Portage vs Nix store directories                                                                                                     |
| Init system      | systemd vs alternatives                                       | most trunks default to systemd; Alpine uses OpenRC, Void uses runit; Devuan and Artix fork on this axis                                                                     |
| C library        | glibc vs musl                                                 | most distributions use the GNU C library (glibc); Alpine uses musl                                                                                                          |
| Support model    | community vs commercial vs compatible clone                   | Debian (community), RHEL (commercial), Rocky Linux (clone of RHEL)                                                                                                          |
| Edition          | general-purpose vs purpose-built defaults                     | Ubuntu flavours (same branch, different desktops), Kali (security tools), postmarketOS (mobile, on Alpine), SteamOS (gaming, on Arch), Omarchy (Hyprland defaults, on Arch) |
| Update atomicity | in-place package updates vs switchable system generations     | conventional package managers update files in place; NixOS switches between immutable generations and can roll back                                                         |

The axes also explain the mildest variants: an “edition” that changes only the desktop and default applications (many Ubuntu derivatives, Zorin OS among them) sits at the leaf end of the tree because none of its distinguishing choices touches packages, cadence, init, or the C library. Variants that touch those deeper axes — Devuan's init, Alpine's C library, NixOS's store — are the ones that move a system to a fork or a trunk.

## The Debian subtree, including Zorin OS[​](#the-debian-subtree-including-zorin-os "Direct link to The Debian subtree, including Zorin OS")

Debian (independent trunk, 1993) is the largest family in the Linux world, both directly and through its biggest branch.

```
Debian

├── Ubuntu (2004) ── the main Debian-derived subtree root

│   ├── Zorin OS

│   ├── Linux Mint (main edition)

│   ├── Pop!_OS

│   ├── elementary OS

│   └── Kubuntu, Xubuntu, Lubuntu, … (official flavours)

├── MX Linux

├── Raspberry Pi OS

├── Kali Linux

└── Devuan (fork)
```

**Ubuntu** (2004) is a Debian derivative that became a subtree root in its own right: hundreds of systems derive from Ubuntu rather than touching Debian directly, while Ubuntu itself remains a derivative by descent. Its Long Term Support (LTS) releases — frozen bases supported for years — set the cadence its whole subtree inherits. **Zorin OS** sits on this branch: it is built on Ubuntu LTS releases, consumes Ubuntu packages through the same `apt`/`.deb` machinery, and follows the Ubuntu support horizon, while contributing its own desktop experience and curated application set on top. Nothing about its placement is exotic — it is a grandchild of Debian by way of Ubuntu, exactly as its package lineage says.

The subtree also teaches the common misplacement: **Linux Mint** has one foot in each branch. Its main edition is Ubuntu-based, but its LMDE (Linux Mint Debian Edition) is based directly on Debian stable — same brand, two different parents, and testers who place “Mint” as a single node on the tree miss which base a given edition actually inherits. Other direct Debian branches include **MX Linux** (built on Debian stable with antiX tooling), **Raspberry Pi OS** (Debian-based and tuned for Raspberry Pi hardware), **Kali Linux** (Debian-based, carrying security-testing tools), and **Devuan**, a **fork** of Debian whose defining change is the init system (its default init system differs from Debian's: it excludes systemd by default), which after the fork point means its packages are maintained separately.

## Other major trunks[​](#other-major-trunks "Direct link to Other major trunks")

### Slackware: the surviving first generation[​](#slackware-the-surviving-first-generation "Direct link to Slackware: the surviving first generation")

Slackware (independent trunk, 1993) is the oldest surviving major distribution and one of the two 1993 roots — the other being Debian — from Linux's first wave (earlier 1992 systems such as SLS and Yggdrasil are extinct). Its deliberately conservative design keeps its own simple package format built on tarballs (tar archives) and minimal automated dependency handling, and its tree has thinned to a few survivors such as Salix OS. Its largest historical effect is indirect: SUSE began in 1994 by packaging a Slackware-based system, then grew into an independent trunk of its own. Slackware shows what a trunk looks like when almost no one branches from it — the tree records descent, not importance.

### Arch: one trunk, many branches[​](#arch-one-trunk-many-branches "Direct link to Arch: one trunk, many branches")

Arch Linux (independent trunk, 2002) is a rolling-release system whose simplicity ethos was inspired by CRUX without descending from it. Its branch structure is lively: **Manjaro** derives from Arch but slows the cadence with its own repositories; **EndeavourOS** and **Garuda** track Arch more directly with different defaults; **Omarchy** is a recent Arch-based system whose distinction is opinionated defaults — a Hyprland-centered desktop setup curated by David Heinemeier Hansson (DHH) — rather than package or cadence changes; **Artix** is an Arch-based fork family that replaces the init system; and **SteamOS**, Valve's gaming system, is an Arch-based fork. The lesson of this subtree is that a derivative can change the release cadence (Manjaro) or the init system (Artix) while remaining on the Arch trunk by package descent — those are branch-level choices, not new trunks.

### Gentoo and the source-based line[​](#gentoo-and-the-source-based-line "Direct link to Gentoo and the source-based line")

Gentoo (independent trunk, roots in 2000, named Gentoo in 2002) inverts the binary-package model: it is a **source-based meta-distribution** whose Portage system builds packages from source recipes on the target machine, so what is inherited down this branch is recipes and configuration machinery rather than prebuilt binaries. Its best-known descendant is not a hobbyist system at all: Google's **ChromeOS** is a heavily modified Gentoo-based system. **Funtoo** is a fork of Gentoo (same recipes, diverged maintenance), and **Calculate Linux** is a Gentoo-based derivative. Placing a source-based system on the tree requires care: two distributions can share recipes and still build incompatible binaries, which is why the Gentoo branch reads as “shared upstream” rather than “shared packages.”

### The RPM line: SUSE, Fedora, and RHEL[​](#the-rpm-line-suse-fedora-and-rhel "Direct link to The RPM line: SUSE, Fedora, and RHEL")

The RPM package-format line (RPM, originally Red Hat Package Manager) has two historic roots. Direction here matters: changes flow **downstream** from parent to derivative, and a system **upstream** of a product is developed earlier in that chain and feeds into the product. **SUSE** (originating 1994) grew from its Slackware-based start into an independent trunk; its community project **openSUSE** produces both Leap (a point-release line drawn from SUSE Linux Enterprise sources) and Tumbleweed (rolling). The other trunk began as **Red Hat Linux**, which in 2003 split into **Fedora** (the community upstream where new technology lands) and **Red Hat Enterprise Linux** (the commercial, long-support product built from Fedora's lineage). **Rocky Linux** and **AlmaLinux** are compatible clones rebuilding RHEL sources under community support — beside RHEL on the tree, not below Fedora. The **CentOS** story shows roles moving: CentOS Linux was a RHEL clone, was discontinued after its 8 release (2021), and was replaced by **CentOS Stream**, which sits *upstream* of RHEL minor releases (between Fedora and RHEL) rather than downstream as a clone. A tree drawn once and never revised misplaces CentOS Stream entirely.

### Independent roots with thin trees[​](#independent-roots-with-thin-trees "Direct link to Independent roots with thin trees")

Several systems are trunks whose branches are few or unusual, and the tree should show them as roots, not as missing data:

* **Alpine Linux** (independent) pairs the musl C library with its own `apk` package manager and is small enough to embed; its notable branch is **postmarketOS**, a mobile system built on Alpine.
* **Void Linux** (independent) uses its own `xbps` package manager and the runit init system, refuses a parent on principle, and has essentially no derivative subtree.
* **NixOS** (independent) is built on the Nix store model — immutable, hash-addressed package directories synthesized into profiles, so the whole system can be switched between generations and rolled back. **GNU Guix** began as a fork of Nix: same store idea, diverged implementation and governance.

### Android: the other kernel-sharing limb[​](#android-the-other-kernel-sharing-limb "Direct link to Android: the other kernel-sharing limb")

Android is the largest “Linux” family most people never see in this tree's terms, and its omission from the trunk diagrams is a scope decision, not a popularity ranking. Android systems share the Linux kernel but not the GNU/Linux userland: their base is the Android Open Source Project (AOSP) — Google's open-source platform built on the kernel plus Android's own runtime and libraries, without the GNU C library, GNU core utilities, or any distribution's package format. Manufacturer systems and the Google Mobile Services (GMS) layer are built on top of AOSP for specific devices; none of that descends from Debian, Arch, or any trunk above.

Within the Android limb, the classic Linux relationships still apply. **CyanogenMod** was a major third-party AOSP-based system; when the company behind it folded in late 2016, the community forked the codebase and re-emerged as **LineageOS** at the end of 2016 — a textbook fork on this limb, diverging from its parent under new governance while continuing to build for many devices. LineageOS survives as a community-maintained, Google-services-free Android, and it is the standard example that the Android tree has its own forks, maintenance lineages, and device branches. Placing Android on the general-purpose tree would force categories (package format, init, C library) that do not apply to it; the correct placement is beside the GNU/Linux limb as a second large branch sharing only the kernel — which is why this guide treats it as a note rather than a lane.

## Where Linux sits in the older Unix tree[​](#where-linux-sits-in-the-older-unix-tree "Direct link to Where Linux sits in the older Unix tree")

Linux itself is a branch of the wider Unix family tree, without being a code descendant of Unix. The historical tree has two great limbs from the original Research Unix at Bell Labs (1969): the **Berkeley Software Distribution (BSD)** limb (FreeBSD, NetBSD, OpenBSD, and through Darwin, macOS) and the AT\&T **System V** limb (Solaris and its descendant illumos, AIX, HP-UX). The Linux kernel (Linus Torvalds, 1991) was written from scratch, inspired by the academic Minix system's design but sharing no Unix code; Linux distributions are classified as **Unix-like** because they implement the same interfaces (standardized as POSIX, the Portable Operating System Interface) and the same tree-and-file model, not because they descend from BSD or System V code. That is why filesystem layouts rhyme across all three limbs while the package lineages in this guide are Linux-internal: Linux distributions inherit from each other, not from the BSDs.

## Compare the relationship types[​](#compare-the-relationship-types "Direct link to Compare the relationship types")

| Relationship      | What flows down the branch                       | Example                                  |
| ----------------- | ------------------------------------------------ | ---------------------------------------- |
| Independent trunk | nothing — own packages, releases, governance     | Debian, Arch, Slackware, Gentoo, Alpine  |
| Derivative        | parent's packages, format, and release cadence   | Ubuntu from Debian; Zorin OS from Ubuntu |
| Fork              | a starting copy, then divergence                 | Devuan from Debian; Funtoo from Gentoo   |
| Compatible clone  | source compatibility, rebuilt under another name | Rocky Linux and AlmaLinux from RHEL      |
| Inspired-by       | ideas only; no packages                          | Arch's debt to CRUX                      |

| Trunk         | Package base                    | Major surviving branches                                     |
| ------------- | ------------------------------- | ------------------------------------------------------------ |
| Debian        | `.deb` packages, `dpkg`/`apt`   | Ubuntu subtree; MX Linux; Raspberry Pi OS; Kali              |
| Slackware     | own tarball packages            | Salix OS; few others                                         |
| SUSE          | RPM                             | openSUSE (Leap, Tumbleweed); SUSE Linux Enterprise           |
| Fedora / RHEL | RPM, `dnf`                      | Fedora; RHEL; Rocky and AlmaLinux clones                     |
| Arch          | `.pkg.tar` packages, `pacman`   | Manjaro; EndeavourOS; Garuda; Omarchy; SteamOS (fork); Artix |
| Gentoo        | source recipes, Portage         | ChromeOS; Funtoo (fork); Calculate Linux                     |
| Alpine        | `apk` packages (musl C library) | postmarketOS                                                 |
| Void          | `xbps` packages, runit init     | essentially none                                             |
| NixOS         | immutable Nix store directories | GNU Guix (fork)                                              |

## Place an unfamiliar distribution[​](#place-an-unfamiliar-distribution "Direct link to Place an unfamiliar distribution")

Placement is a package question, answered in this order:

1. **Whose repositories provide the default binaries, and in what format?** Consuming Ubuntu's archives makes the system Ubuntu-lineage whatever the brand says; consuming none makes it a trunk or a fork.
2. **Whose release cadence does it follow?** Tracking Ubuntu LTS point releases confirms the Ubuntu branch; tracking Debian stable directly (LMDE) places it in the other Mint branch. Cadence divergence (Manjaro slowing Arch) keeps the branch and changes its tempo.
3. **What was deliberately changed at the fork point, if anything?** Init system (Devuan, Artix), C library (Alpine stands alone here), or package manager indicate a fork or a new trunk rather than a plain derivative.
4. **Is compatibility the goal rather than descent?** If the system rebuilds another product's sources to match it (Rocky from RHEL), place it beside that product as a clone, not underneath the product's parent.

Worked examples: **Zorin OS** — Ubuntu repositories, Ubuntu LTS cadence, custom desktop: Ubuntu branch, Debian grandchild. **LMDE** — Debian repositories and stable cadence under the Mint brand: direct Debian branch. **Rocky Linux** — rebuilt RHEL sources, no Fedora packages consumed: clone beside RHEL. **ChromeOS** — Gentoo recipes and machinery under a closed product: a heavily modified Gentoo-based derivative.

## Misreadings that put a distribution on the wrong branch[​](#misreadings-that-put-a-distribution-on-the-wrong-branch "Direct link to Misreadings that put a distribution on the wrong branch")

* **Brand is not lineage.** One brand can span two branches (Linux Mint), and one branch carries many brands (Debian).
* **Desktop is not lineage.** A custom desktop environment changes defaults, not packages; Zorin OS's desktop does not move it off the Ubuntu branch.
* **Popularity is not trunk status.** Void Linux is small and independent; Ubuntu is enormous and a derivative. Tree position measures descent.
* **“Based on” is ambiguous until classified.** It can mean binary derivative, source fork, compatible clone, or inspired-by; the operational consequences (update source, cadence, compatibility) differ in each case.
* **Trees rot.** Parents die (CentOS Linux), branches rebase onto new parents, and roles reverse (CentOS Stream moved upstream of RHEL). A family tree is a snapshot with a review date.

## Production checklist[​](#production-checklist "Direct link to Production checklist")

* Record a candidate distribution's branch, package base, and release cadence (including its Long Term Support (LTS) horizon) before evaluating features; the branch determines where updates come from.
* Confirm whether security updates flow from the parent's repositories unchanged, or are rebuilt and delayed by the derivative — and who carries that delay.
* For forks, identify the divergence (init system, package manager, C library) and whether its packages remain interchangeable with the parent's.
* For clones, verify the compatibility promise in writing (which product, which version, what testing) rather than assuming “rebuild” means bit-identical.
* Treat a parent's end-of-life as a risk to every descendant: track the trunk's support policy, not only the derivative's, and note the rebase path if the parent dies.
* When moving between relatives on the same branch, expect package-level portability but edition-level surprises; verify the target's own defaults rather than assuming its parent's.

## Next[​](#next "Direct link to Next")

* Revisit [Choosing and operating a traffic architecture](/docs/networking/architecture-selection.md) for placing hosts from any branch behind the traffic machinery.
* Continue to [Reverse proxies](/docs/networking/reverse-proxies.md) for the server configuration layer such hosts commonly run.

## References[​](#references "Direct link to References")

* [Debian Wiki: Derivatives](https://wiki.debian.org/Derivatives) — Debian's own categorization of direct and indirect derivatives
* [Arch Wiki: Arch-based distributions](https://wiki.archlinux.org/title/Arch-based_distributions)
* [LWN.net: Distributions](https://lwn.net/Distributions/) — long-running survey of distribution lineages
* [DistroWatch](https://distrowatch.com/) — distribution database with family groupings (its popularity ranking is page-hit based and is not a lineage measure)
