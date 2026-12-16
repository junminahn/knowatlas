import { DiagramText, Figure, Node, PathArrow } from './primitives';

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
