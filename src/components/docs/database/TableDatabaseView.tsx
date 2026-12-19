import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  DbCollection,
  DbCollectionRow,
  ColumnSchema,
  ColumnType,
} from '../../../types/docs.ts';
import { TableHeaderCell } from './TableHeaderCell.tsx';
import { TableRowCell } from './TableRowCell.tsx';
import { AddColumnModal } from './AddColumnModal.tsx';
import { DbAiAutofillModal } from './DbAiAutofillModal.tsx';
import { SidePeekDrawer } from '../SidePeekDrawer.tsx';
import {
  getCachedDbCollectionRows,
  loadDbCollectionRows,
  saveDbCollectionRow,
  deleteDbCollectionRow,
  saveDbCollection,
} from '../../../services/docsDb.ts';
import { useElementWidth } from '../../../hooks/useResizablePanel.ts';
import { computeElasticSlotWidth } from '../../../utils/toolbarDensity.ts';
import {
  Plus,
  Search,
  Trash2,
  SlidersHorizontal,
  Table,
  ChevronDown,
  ArrowUpRight,
} from 'lucide-react';

interface TableDatabaseViewProps {
  collection: DbCollection;
  onUpdateCollection?: (col: DbCollection) => void;
}

const TABLE_SEARCH_SLOT_POLICY = { reserved: 380, min: 108, max: 168 } as const;

export const TableDatabaseView: React.FC<TableDatabaseViewProps> = ({
  collection,
  onUpdateCollection,
}) => {
  const [renderedCollectionId, setRenderedCollectionId] = useState<string>(collection.id);
  const [rows, setRows] = useState<DbCollectionRow[]>(
    () => getCachedDbCollectionRows(collection.id) ?? []
  );
  const [loading, setLoading] = useState<boolean>(
    () => getCachedDbCollectionRows(collection.id) === null
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [isAddColModalOpen, setIsAddColModalOpen] = useState(false);
  const [aiAutofillColumn, setAiAutofillColumn] = useState<ColumnSchema | null>(null);
  const [activeRowId, setActiveRowId] = useState<string | null>(null);
  const [isSidePeekMaximized, setIsSidePeekMaximized] = useState(false);
  const [activeViewId, setActiveViewId] = useState<string>(
    collection.views?.[0]?.id || 'v1'
  );
  if (renderedCollectionId !== collection.id) {
    setRenderedCollectionId(collection.id);
    const cached = getCachedDbCollectionRows(collection.id);
    setRows(cached ?? []);
    setLoading(cached === null);
    setActiveRowId(null);
    setActiveViewId(collection.views?.[0]?.id || 'v1');
  }
  const tableStageRef = useRef<HTMLDivElement>(null);
  const tableStageWidth = useElementWidth(tableStageRef);
  const searchSlotWidth = computeElasticSlotWidth(
    tableStageWidth,
    TABLE_SEARCH_SLOT_POLICY.reserved,
    TABLE_SEARCH_SLOT_POLICY.min,
    TABLE_SEARCH_SLOT_POLICY.max
  );

  // 加载数据行（已命中缓存时零闪烁首帧呈现并后台静默校对）
  useEffect(() => {
    let isMounted = true;
    const hasWarm = getCachedDbCollectionRows(collection.id) !== null;
    const fetchRows = async () => {
      if (!hasWarm) {
        setLoading(true);
      }
      try {
        const fetched = await loadDbCollectionRows(collection.id);
        if (isMounted) {
          setRows(fetched.sort((a, b) => a.sortOrder - b.sortOrder));
        }
      } catch (err) {
        console.error('Failed to load collection rows:', err);
      } finally {
        if (isMounted) setLoading(false);
      }
    };
    void fetchRows();
    return () => {
      isMounted = false;
    };
  }, [collection.id]);

  // 列顺序解析
  const columns: ColumnSchema[] = useMemo(() => {
    return Object.values(collection.schema);
  }, [collection.schema]);

  // 多视图 Tab 定义
  const views = useMemo(() => {
    return (
      collection.views || [
        { id: 'v1', name: '全景调研表', type: 'table' as const },
      ]
    );
  }, [collection.views]);

  // 搜索与视图过滤
  const filteredRows = useMemo(() => {
    let result = rows;

    // 按当前视图进行模块过滤 (支持 U2, U3, U1 视图 Tab 过滤)
    const currentView = views.find((v) => v.id === activeViewId);
    if (currentView) {
      if (currentView.name.includes('U2')) {
        result = result.filter(
          (r) => r.cells.col_module === 'opt_u2' || !r.cells.col_module
        );
      } else if (currentView.name.includes('U3')) {
        result = result.filter(
          (r) => r.cells.col_module === 'opt_u3' || !r.cells.col_module
        );
      } else if (currentView.name.includes('U1')) {
        result = result.filter(
          (r) => r.cells.col_module === 'opt_u1' || !r.cells.col_module
        );
      }
    }

    if (!searchQuery.trim()) return result;
    const q = searchQuery.toLowerCase().trim();
    return result.filter((row) => {
      return Object.values(row.cells).some((val) => {
        if (val === null || val === undefined) return false;
        return String(val).toLowerCase().includes(q);
      });
    });
  }, [rows, searchQuery, activeViewId, views]);

  // 1. 单元格修改并原子持久化
  const handleCellChange = async (rowId: string, colId: string, newVal: any) => {
    const updatedRows = rows.map((r) => {
      if (r.id !== rowId) return r;
      return {
        ...r,
        cells: {
          ...r.cells,
          [colId]: newVal,
        },
        updatedAt: Date.now(),
      };
    });
    setRows(updatedRows);

    const targetRow = updatedRows.find((r) => r.id === rowId);
    if (targetRow) {
      await saveDbCollectionRow(targetRow);
    }
  };

  const handleBatchAutofill = async (
    colId: string,
    updates: Array<{ rowId: string; value: string }>
  ) => {
    const updateMap = new Map(updates.map((u) => [u.rowId, u.value]));
    const now = Date.now();
    const updatedRows = rows.map((r) => {
      if (!updateMap.has(r.id)) return r;
      return {
        ...r,
        cells: { ...r.cells, [colId]: updateMap.get(r.id) },
        updatedAt: now,
      };
    });
    setRows(updatedRows);
    for (const r of updatedRows) {
      if (updateMap.has(r.id)) {
        await saveDbCollectionRow(r);
      }
    }
  };

  // 2. 新增数据行并自动打开 Side Peek
  const handleAddRow = async () => {
    const newRowId = 'row_' + Date.now();
    const titleCol = columns[0];
    const initialCells: Record<string, any> = {};
    if (titleCol) {
      initialCells[titleCol.id] = '未命名记录';
    }
    const newRow: DbCollectionRow = {
      id: newRowId,
      collectionId: collection.id,
      cells: initialCells,
      sortOrder: (rows[rows.length - 1]?.sortOrder || 0) + 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    const nextRows = [...rows, newRow];
    setRows(nextRows);
    setActiveRowId(newRowId);
    await saveDbCollectionRow(newRow);
  };

  // 3. 删除数据行
  const handleDeleteRow = async (rowId: string) => {
    const nextRows = rows.filter((r) => r.id !== rowId);
    setRows(nextRows);
    if (activeRowId === rowId) {
      setActiveRowId(null);
    }
    await deleteDbCollectionRow(collection.id, rowId);
  };

  // 4. 更新列属性
  const handleUpdateColumn = async (updatedCol: ColumnSchema) => {
    const nextSchema = {
      ...collection.schema,
      [updatedCol.id]: updatedCol,
    };
    const nextCollection: DbCollection = {
      ...collection,
      schema: nextSchema,
      updatedAt: Date.now(),
    };
    onUpdateCollection?.(nextCollection);
    await saveDbCollection(nextCollection);
  };

  // 5. 删除字段列
  const handleDeleteColumn = async (colId: string) => {
    const nextSchema = { ...collection.schema };
    delete nextSchema[colId];

    const nextRows = rows.map((r) => {
      const nextCells = { ...r.cells };
      delete nextCells[colId];
      return { ...r, cells: nextCells };
    });
    setRows(nextRows);

    const nextCollection: DbCollection = {
      ...collection,
      schema: nextSchema,
      updatedAt: Date.now(),
    };
    onUpdateCollection?.(nextCollection);
    await saveDbCollection(nextCollection);

    for (const r of nextRows) {
      await saveDbCollectionRow(r);
    }
  };

  // 6. 添加新字段列
  const handleAddColumn = async (name: string, type: ColumnType) => {
    const colId = 'col_' + Date.now().toString(36);
    let options = undefined;
    if (type === 'select' || type === 'status') {
      options = [
        { id: 'opt_1', label: '进行中', color: 'sky' },
        { id: 'opt_2', label: '已完成', color: 'emerald' },
      ];
    }
    const newCol: ColumnSchema = {
      id: colId,
      name,
      type,
      width: 150,
      options,
    };
    const nextSchema = {
      ...collection.schema,
      [colId]: newCol,
    };
    const nextCollection: DbCollection = {
      ...collection,
      schema: nextSchema,
      updatedAt: Date.now(),
    };
    onUpdateCollection?.(nextCollection);
    await saveDbCollection(nextCollection);
  };

  const selectedRow = rows.find((r) => r.id === activeRowId);

  return (
    <div className="flex-1 flex h-full w-full bg-canvas-default text-fg-primary overflow-hidden select-none">
      {/* 左侧表格主体 */}
      <div
        ref={tableStageRef}
        className={`flex-1 flex flex-col h-full min-w-0 overflow-hidden transition-all duration-200 ${
          selectedRow && !isSidePeekMaximized ? 'opacity-95' : ''
        }`}
      >
        {/* 顶部多视图 Tab 栏与工具栏 (49px 高度对齐基准线 + 统一 L1 呼吸留白) */}
        <div className="h-header border-b border-border-subtle vk-stage-gutter-x flex items-center justify-between gap-3 bg-canvas-default shrink-0 min-w-0">
          <div className="flex items-center gap-1 min-w-0 flex-1 overflow-x-auto no-scrollbar">
            {views.map((v) => {
              const isActive = activeViewId === v.id;
              return (
                <button
                  key={v.id}
                  onClick={() => setActiveViewId(v.id)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-control text-xs font-medium transition-colors shrink-0 whitespace-nowrap ${
                    isActive
                      ? 'bg-mist-active text-fg-primary border border-border-default'
                      : 'text-fg-secondary hover:text-fg-primary hover:bg-mist-hover border border-transparent'
                  }`}
                >
                  <Table size={13} className={isActive ? 'text-brand-primary' : 'text-fg-muted'} />
                  <span>{v.name}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div style={{ width: searchSlotWidth }} className="relative shrink-0">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-fg-muted"
              />
              <input
                type="text"
                placeholder="搜索记录..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full h-7 vk-input rounded-control pl-8 pr-2.5 text-xs"
              />
            </div>

            <button
              onClick={() => setIsAddColModalOpen(true)}
              className="h-7 w-7 flex items-center justify-center vk-btn-ghost rounded-control shrink-0"
              title="添加属性字段"
            >
              <SlidersHorizontal size={13} />
            </button>

            <button
              onClick={handleAddRow}
              className="flex items-center gap-1.5 h-7 px-3 vk-btn-primary rounded-control text-xs font-medium shrink-0 whitespace-nowrap"
            >
              <Plus size={13} strokeWidth={2.5} />
              <span>新建</span>
              <ChevronDown size={12} className="opacity-70" />
            </button>
          </div>
        </div>

        {/* 表格容器 */}
        <div className="flex-1 overflow-auto vk-stage-ambient">
          <table className="w-full border-collapse text-left border-b border-border-subtle">
            <thead>
              <tr className="bg-gradient-to-b from-[#232932] to-[#1b2027] border-b border-border-default shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] sticky top-0 z-20">
                <th className="w-10 px-2 py-2 text-center text-ui-xs text-fg-muted border-r border-border-subtle tabular-nums select-none">
                  #
                </th>
                {columns.map((col, idx) => (
                  <th
                    key={col.id}
                    style={{ minWidth: col.width || 140, width: col.width || 140 }}
                    className="p-0 border-r border-border-subtle"
                  >
                    <TableHeaderCell
                      column={col}
                      isFirst={idx === 0}
                      onUpdateColumn={handleUpdateColumn}
                      onDeleteColumn={handleDeleteColumn}
                      onAiAutofill={(targetCol) => setAiAutofillColumn(targetCol)}
                    />
                  </th>
                ))}
                <th className="w-10 px-2 py-1 text-center border-r border-border-subtle">
                  <button
                    onClick={() => setIsAddColModalOpen(true)}
                    className="p-1 hover:bg-mist-hover text-fg-muted hover:text-fg-primary rounded transition-colors"
                    title="添加新列"
                  >
                    <Plus size={14} />
                  </button>
                </th>
                <th className="flex-1" />
              </tr>
            </thead>

            {/* 表体 */}
            <tbody>
              {filteredRows.map((row, rowIdx) => {
                const isRowActive = activeRowId === row.id;
                return (
                  <tr
                    key={row.id}
                    className={`group border-b border-border-subtle transition-colors h-9 ${
                      isRowActive
                        ? 'bg-brand-subtle'
                        : 'hover:bg-mist-hover'
                    }`}
                  >
                    {/* 序号与删除按钮 */}
                    <td className="w-10 px-2 text-center border-r border-border-subtle relative">
                      <span className="text-ui-xs text-fg-muted font-mono tabular-nums group-hover:hidden select-none">
                        {rowIdx + 1}
                      </span>
                      <button
                        onClick={() => handleDeleteRow(row.id)}
                        className="hidden group-hover:flex items-center justify-center w-full text-fg-muted hover:text-intent-danger-fg transition-colors"
                        title="删除此行"
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>

                    {/* 单元格渲染 (第一列增加 Notion 风格「打开」预览胶囊) */}
                    {columns.map((col, colIdx) => (
                      <td
                        key={col.id}
                        className="p-0 border-r border-border-subtle h-9 overflow-hidden relative"
                      >
                        <div className="flex items-center h-full w-full group/cell">
                          {colIdx === 0 && (
                            <button
                              onClick={() => setActiveRowId(row.id)}
                              className="opacity-0 group-hover/cell:opacity-100 flex items-center gap-0.5 px-1.5 py-0.5 vk-btn text-fg-primary rounded-item text-ui-2xs ml-1.5 transition-all shrink-0"
                              title="在侧边预览抽屉打开 (Side Peek)"
                            >
                              <span>打开</span>
                              <ArrowUpRight size={10} />
                            </button>
                          )}
                          <div className="flex-1 h-full min-w-0">
                            <TableRowCell
                              column={col}
                              value={row.cells[col.id]}
                              onChange={(val) => handleCellChange(row.id, col.id, val)}
                              isPrimary={colIdx === 0}
                            />
                          </div>
                        </div>
                      </td>
                    ))}

                    <td className="border-r border-border-subtle" />
                    <td />
                  </tr>
                );
              })}

              {/* 底部快速新增行 */}
              <tr
                onClick={handleAddRow}
                className="border-b border-border-subtle hover:bg-mist-hover cursor-pointer transition-colors h-8 text-fg-muted hover:text-fg-primary"
              >
                <td className="w-10 px-2 text-center border-r border-border-subtle">
                  <Plus size={12} className="mx-auto" />
                </td>
                <td colSpan={columns.length + 2} className="px-3 text-xs">
                  + 新增记录
                </td>
              </tr>
            </tbody>
          </table>

          {/* 空数据提示 */}
          {!loading && filteredRows.length === 0 && (
            <div className="py-16 text-center text-slate-500 text-xs flex flex-col items-center justify-center gap-2">
              <Table size={24} className="opacity-40" />
              <span>暂无记录</span>
            </div>
          )}
        </div>

        {/* 底部汇总统计 (移除开发引擎水印) */}
        <div className="h-8 border-t border-border-subtle px-4 flex items-center justify-between text-ui-xs text-fg-muted bg-canvas-sidebar shrink-0 tabular-nums">
          <div>共计 {filteredRows.length} 项记录</div>
        </div>
      </div>

      {/* 右侧 Notion 经典 Side Peek 侧边预览抽屉 */}
      {selectedRow && (
        <SidePeekDrawer
          collection={collection}
          row={selectedRow}
          isMaximized={isSidePeekMaximized}
          onToggleMaximize={() => setIsSidePeekMaximized(!isSidePeekMaximized)}
          onClose={() => {
            setActiveRowId(null);
            setIsSidePeekMaximized(false);
          }}
          onUpdateCell={handleCellChange}
          onDeleteRow={handleDeleteRow}
          onAddColumn={handleAddColumn}
        />
      )}

      {/* 添加新列模态框 */}
      <AddColumnModal
        isOpen={isAddColModalOpen}
        onClose={() => setIsAddColModalOpen(false)}
        onAdd={handleAddColumn}
      />

      <DbAiAutofillModal
        column={aiAutofillColumn}
        columns={columns}
        rows={filteredRows}
        onClose={() => setAiAutofillColumn(null)}
        onApplyCells={async (updates) => {
          if (!aiAutofillColumn) return;
          await handleBatchAutofill(aiAutofillColumn.id, updates);
        }}
      />
    </div>
  );
};
