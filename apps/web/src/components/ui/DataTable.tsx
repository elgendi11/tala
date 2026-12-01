import React from 'react';
import { EmptyState, TableSkeleton } from './Feedback';
import { useApp } from '../../context/AppContext';
import './ui.css';

export interface Column<T> {
  key: string;
  header: string;
  align?: 'start' | 'end' | 'center';
  render: (row: T) => React.ReactNode;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  data: T[];
  rowKey: (row: T) => string;
  loading?: boolean;
  onResetFilters?: () => void;
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  data,
  rowKey,
  loading = false,
  onResetFilters,
  onRowClick,
}: DataTableProps<T>) {
  const { t } = useApp();

  if (loading) {
    return (
      <div className="glass-panel">
        <TableSkeleton rows={5} cols={columns.length} />
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="glass-panel">
        <EmptyState
          title={t.common.noResults}
          description={t.common.noResultsDesc}
          actionLabel={onResetFilters ? t.common.resetFilters : undefined}
          onAction={onResetFilters}
        />
      </div>
    );
  }

  return (
    <div className="glass-panel table-container">
      <table className="luxury-table">
        <thead>
          <tr>
            {columns.map((col) => (
              <th key={col.key} style={{ textAlign: col.align ?? 'start' }}>
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              style={onRowClick ? { cursor: 'pointer' } : undefined}
            >
              {columns.map((col) => (
                <td key={col.key} style={{ textAlign: col.align ?? 'start' }}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

