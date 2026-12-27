import { ResponsiveSankey } from '@nivo/sankey';
import { CATEGORICAL, CHROME, nivoTheme } from './palette';
import type { SankeyData } from './sankey';

const STRUCTURAL_NODES = new Set(['Income', 'Debit', 'Stocks', '401k']);

interface CategoryFlowSankeyProps {
  data: SankeyData;
}

export default function CategoryFlowSankey({ data }: CategoryFlowSankeyProps) {
  if (data.links.length === 0) {
    return <p>Not enough data yet to show money flow for this range.</p>;
  }

  // Categorical hues go to expense categories (+ "Other") in fixed order; structural
  // nodes (Income/Debit/accounts) get a neutral gray — they're anchors, not a "series".
  const categoryNodeIds = data.nodes.map((n) => n.id).filter((id) => !STRUCTURAL_NODES.has(id));
  const colorByNode = new Map<string, string>();
  categoryNodeIds.forEach((id, i) => colorByNode.set(id, CATEGORICAL[i % CATEGORICAL.length]));

  return (
    <div style={{ height: 420 }}>
      <ResponsiveSankey
        data={data}
        theme={nivoTheme()}
        margin={{ top: 20, right: 140, bottom: 20, left: 100 }}
        colors={(node) => colorByNode.get(node.id) ?? CHROME.mutedInk}
        nodeOpacity={1}
        nodeThickness={16}
        nodeSpacing={16}
        nodeBorderWidth={0}
        linkOpacity={0.4}
        linkBlendMode="normal"
        enableLinkGradient
        labelPosition="outside"
        labelOrientation="horizontal"
        valueFormat={(v) => `$${Number(v).toLocaleString()}`}
        animate={false}
      />
    </div>
  );
}
