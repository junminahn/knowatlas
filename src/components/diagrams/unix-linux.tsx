import { Arrow, DiagramText, Figure, Node } from './primitives';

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
