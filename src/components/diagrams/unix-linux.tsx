import { Arrow, DiagramText, Figure, Node, PathArrow } from './primitives';

/**
 * The Linux Filesystem Hierarchy Standard (FHS) read by lifetime and
 * sharing: static/shareable programs, static host-specific configuration,
 * variable persistent state, and the runtime/user/served-data group.
 * Virtual filesystems and mounts graft onto the same single tree.
 */
export function FilesystemGroupsDiagram() {
  return (
    <Figure
      title="Filesystem groups by lifetime and sharing"
      description="A single root directory branches into four groups. Programs and libraries under /usr and /opt are static and shareable between hosts. Configuration and boot files under /etc and /boot are static but specific to this host. Variable state under /var/lib, /var/log, and /var/cache changes while the system runs and persists. Runtime, people, and served data under /run, /tmp, /home, /root, and /srv range from this-boot runtime files to long-lived data. Virtual filesystems such as /proc and /sys, and separately mounted filesystems, graft onto the same tree at mount points."
      caption="Classify a path by whether it changes and whether it can be shared — the branch follows from those two answers."
      viewBox="0 0 880 520"
    >
      <Node x={16} y={232} w={120} h={56} title="/" lines={[]} />

      <Node
        x={220}
        y={16}
        w={480}
        h={88}
        tone="accent"
        title="Programs and libraries"
        lines={['/usr · /opt add-ons', 'static · shareable between hosts']}
      />
      <Node
        x={220}
        y={140}
        w={480}
        h={88}
        tone="accent"
        title="Configuration and boot"
        lines={['/etc · /boot', 'static · specific to this host']}
      />
      <Node
        x={220}
        y={264}
        w={480}
        h={88}
        tone="accent"
        title="Variable state"
        lines={['/var/lib · /var/log · /var/cache', 'changes while running · persists']}
      />
      <Node
        x={220}
        y={388}
        w={480}
        h={88}
        tone="accent"
        title="Runtime, people, and served data"
        lines={['/run · /tmp · /home · /root · /srv', 'this-boot runtime to long-lived data']}
      />

      <PathArrow d="M136 260 H178 V60 H220" />
      <PathArrow d="M136 260 H178 V184 H220" />
      <PathArrow d="M136 260 H178 V308 H220" />
      <PathArrow d="M136 260 H178 V432 H220" />

      <DiagramText x={440} y={508} size={13}>
        Virtual filesystems (/proc, /sys, /dev) graft onto the same tree at mount points
      </DiagramText>
    </Figure>
  );
}

/**
 * Major Linux distribution lineages as lanes: independent trunks (Debian,
 * Arch, Slackware, Gentoo) with their best-known derivative branches, plus
 * independent roots that spawned few derivatives. Leaf names are
 * illustrative major branches, not an exhaustive registry.
 */
export function LinuxFamilyTreeDiagram() {
  return (
    <Figure
      title="Major Linux distribution family trees"
      description="Five lanes show major lineages left to right. Debian, an independent trunk from 1993, branches to Ubuntu (2004), whose derivatives include Zorin OS, Linux Mint, Pop!_OS, and elementary OS. Arch, an independent trunk from 2002, branches to Manjaro, with Arch-based systems including EndeavourOS, Garuda, SteamOS, and Artix. Slackware, an independent trunk from 1993, has few surviving derivatives such as Salix OS, and SUSE began in 1994 as a Slackware-based system. Gentoo, an independent source-based trunk, branches to ChromeOS and to Funtoo, a fork, plus Calculate Linux. Independent roots — Alpine, Void Linux, and NixOS — are trunks in their own right with few derivatives."
      caption="A derivative inherits its parent's packages and release cadence, so its place in the tree is set by lineage, not by brand or desktop."
      viewBox="0 0 880 640"
    >
      <Node x={16} y={12} w={170} h={88} title="Debian" lines={['independent trunk', 'est. 1993']} />
      <Node x={238} y={12} w={180} h={88} tone="accent" title="Ubuntu" lines={['2004 · Debian-based']} />
      <Node
        x={482}
        y={12}
        w={382}
        h={88}
        title="Ubuntu derivatives"
        lines={['Zorin OS · Linux Mint · Pop!_OS', 'elementary OS · official flavours']}
      />
      <Arrow x1={186} y1={56} x2={238} y2={56} />
      <Arrow x1={418} y1={56} x2={482} y2={56} />

      <Node x={16} y={130} w={170} h={88} title="Arch" lines={['independent trunk', 'est. 2002']} />
      <Node x={238} y={130} w={180} h={88} tone="accent" title="Manjaro" lines={['own repositories']} />
      <Node
        x={482}
        y={130}
        w={382}
        h={88}
        title="Arch-based systems"
        lines={['EndeavourOS · Garuda', 'SteamOS (Valve) · Artix']}
      />
      <Arrow x1={186} y1={174} x2={238} y2={174} />
      <Arrow x1={418} y1={174} x2={482} y2={174} />

      <Node x={16} y={248} w={170} h={88} title="Slackware" lines={['independent trunk', 'est. 1993']} />
      <Node
        x={238}
        y={248}
        w={626}
        h={88}
        title="Few surviving derivatives"
        lines={['Salix OS and a handful of relatives', 'SUSE began in 1994 as a Slackware-based system']}
      />
      <Arrow x1={186} y1={292} x2={238} y2={292} />

      <Node x={16} y={366} w={170} h={88} title="Gentoo" lines={['independent trunk', 'source-based']} />
      <Node x={238} y={366} w={180} h={88} tone="accent" title="ChromeOS" lines={['Google · heavily modified']} />
      <Node x={482} y={366} w={382} h={88} title="Other Gentoo-based" lines={['Funtoo (fork)', 'Calculate Linux']} />
      <Arrow x1={186} y1={410} x2={238} y2={410} />
      <Arrow x1={418} y1={410} x2={482} y2={410} />

      <Node x={16} y={484} w={170} h={88} title="Independent" titleSize={16} lines={['own trunk each']} />
      <Node
        x={238}
        y={484}
        w={626}
        h={88}
        title="Independent roots with few derivatives"
        lines={['Alpine (postmarketOS) · Void Linux', 'NixOS · GNU Guix (fork)']}
      />
      <Arrow x1={186} y1={528} x2={238} y2={528} />

      <DiagramText x={440} y={612} size={13}>
        Leaf names are illustrative major branches — most also have forks and sub-branches
      </DiagramText>
    </Figure>
  );
}
