import React from 'react';
import { Watch, Gem, Briefcase, Glasses, Sparkles, Plus } from 'lucide-react';
import { Product } from '../../data/mockData';
import { useApp } from '../../context/AppContext';
import { Badge } from './Badge';
import { Button } from './Button';

const categoryIcon = (cat: Product['category']) => {
  switch (cat) {
    case 'watches':
      return <Watch size={30} />;
    case 'jewelry':
      return <Gem size={30} />;
    case 'leather':
      return <Briefcase size={30} />;
    case 'eyewear':
      return <Glasses size={30} />;
    case 'fragrance':
      return <Sparkles size={30} />;
  }
};

interface ProductCardProps {
  product: Product;
  onSelect: (p: Product) => void;
  actionLabel?: string;
}

export const ProductCard: React.FC<ProductCardProps> = ({ product, onSelect, actionLabel }) => {
  const { lang, formatMoney, t } = useApp();
  const out = product.stock === 0;
  const low = product.stock > 0 && product.stock <= product.reorderPoint;

  return (
    <div
      className="glass-panel glass-interactive product-card"
      onClick={() => !out && onSelect(product)}
      style={out ? { opacity: 0.6, cursor: 'not-allowed' } : undefined}
    >
      <div className="product-swatch">
        <div className="product-swatch-glow" style={{ background: product.accentColor }} />
        <div style={{ color: product.accentColor, position: 'relative', zIndex: 1 }}>
          {categoryIcon(product.category)}
        </div>
        <div style={{ position: 'absolute', top: 8, insetInlineEnd: 8 }}>
          <Badge tone={out ? 'danger' : low ? 'warning' : 'success'}>
            {out ? t.status.outOfStock : `${product.stock} ${t.pos.stockLeft}`}
          </Badge>
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 11, color: 'var(--gold-primary)', fontWeight: 600 }}>
            {product.brand}
          </span>
          <span className="tabular-nums" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {product.sku}
          </span>
        </div>
        <div style={{ fontSize: 14, fontWeight: 600, color: 'var(--text-primary)' }}>
          {lang === 'ar' ? product.nameAr : product.name}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
          {lang === 'ar' ? product.materialAr : product.material}
        </div>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          paddingTop: 10,
          borderTop: '1px solid var(--border-subtle)',
        }}
      >
        <span className="tabular-nums" style={{ fontSize: 15, fontWeight: 700, color: 'var(--gold-primary)' }}>
          {formatMoney(product.price)}
        </span>
        <Button
          size="sm"
          variant={out ? 'ghost' : 'glass'}
          disabled={out}
          icon={<Plus size={14} />}
          onClick={(e) => {
            e.stopPropagation();
            if (!out) onSelect(product);
          }}
        >
          {actionLabel ?? (lang === 'ar' ? 'إضافة' : 'Add')}
        </Button>
      </div>
    </div>
  );
};

