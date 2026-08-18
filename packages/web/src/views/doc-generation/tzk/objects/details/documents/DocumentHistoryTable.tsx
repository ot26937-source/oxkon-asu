'use client'

// React Imports
import { useMemo, useState } from 'react'

// MUI Imports
import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Divider from '@mui/material/Divider'
import TablePagination from '@mui/material/TablePagination'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'

// Third-party Imports
import { rankItem } from '@tanstack/match-sorter-utils'
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  useReactTable
} from '@tanstack/react-table'
import type { ColumnDef, FilterFn } from '@tanstack/react-table'

// Type Imports
import type { DocumentJob } from '@/types/apps/tzkTypes'

// Component Imports
import CustomTextField from '@core/components/mui/TextField'
import TablePaginationComponent from '@components/TablePaginationComponent'
import StatusChip from '../../../shared/StatusChip'
import { documentModeLabels, formatBytes, jobStatusMeta } from '../../../shared/labels'

// Style Imports
import tableStyles from '@core/styles/table.module.css'

/** Фильтр таблиц шаблона: объявлен в типах @tanstack/table-core, поэтому обязателен и здесь. */
const fuzzyFilter: FilterFn<any> = (row, columnId, value, addMeta) => {
  const itemRank = rankItem(row.getValue(columnId), value)

  addMeta({ itemRank })

  return itemRank.passed
}

const columnHelper = createColumnHelper<DocumentJob>()

const DocumentHistoryTable = ({ documents }: { documents: DocumentJob[] }) => {
  // States
  const [globalFilter, setGlobalFilter] = useState('')

  const columns = useMemo<ColumnDef<DocumentJob, any>[]>(
    () => [
      columnHelper.accessor('createdAt', {
        header: 'Создан',
        cell: ({ row }) => <Typography>{new Date(row.original.createdAt).toLocaleString('ru-RU')}</Typography>
      }),
      columnHelper.accessor('mode', {
        header: 'Режим',
        cell: ({ row }) => <Typography color='text.primary'>{documentModeLabels[row.original.mode]}</Typography>
      }),
      columnHelper.accessor('datasetVersion', {
        header: 'Датасет',
        cell: ({ row }) => <Typography>{`v${row.original.datasetVersion}`}</Typography>
      }),
      columnHelper.accessor('templateVersion', {
        header: 'Шаблон',
        cell: ({ row }) => <Typography>{row.original.templateVersion ?? 'из образа'}</Typography>
      }),
      columnHelper.accessor('status', {
        header: 'Статус',
        cell: ({ row }) => (
          <div className='flex items-center gap-2'>
            <StatusChip meta={jobStatusMeta[row.original.status]} />
            {row.original.error && (
              <Tooltip title={row.original.error}>
                <i className='tabler-alert-circle text-error' />
              </Tooltip>
            )}
            {row.original.warnings && row.original.warnings.length > 0 && (
              <Tooltip title={row.original.warnings.join('; ')}>
                <i className='tabler-alert-triangle text-warning' />
              </Tooltip>
            )}
          </div>
        )
      }),
      columnHelper.display({
        id: 'artifacts',
        header: 'Файлы',
        cell: ({ row }) =>
          row.original.artifacts.length === 0 ? (
            <Typography>—</Typography>
          ) : (
            <div className='flex items-center gap-3'>
              {row.original.artifacts.map(artifact => (
                <Tooltip key={artifact.type} title={`${formatBytes(artifact.bytes)}, sha256 ${artifact.sha256}`}>
                  <Typography
                    component='a'
                    href={artifact.presignedUrl}
                    target='_blank'
                    rel='noreferrer'
                    color='primary.main'
                    className='flex items-center gap-1'
                  >
                    <i className='tabler-download' />
                    {artifact.type.toUpperCase()}
                  </Typography>
                </Tooltip>
              ))}
            </div>
          )
      })
    ],
    []
  )

  const table = useReactTable({
    data: documents,
    columns,
    filterFns: { fuzzy: fuzzyFilter },
    state: { globalFilter },
    initialState: { pagination: { pageSize: 10 } },
    globalFilterFn: fuzzyFilter,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel()
  })

  return (
    <Card>
      <CardHeader title='История генераций' subheader={`Всего: ${documents.length}`} />
      <Divider />
      <div className='flex flex-wrap justify-between gap-4 p-6'>
        <CustomTextField
          value={globalFilter}
          onChange={e => setGlobalFilter(e.target.value)}
          placeholder='Поиск по версии, режиму, дате'
          className='max-sm:is-full'
        />
      </div>
      <div className='overflow-x-auto'>
        <table className={tableStyles.table}>
          <thead>
            {table.getHeaderGroups().map(headerGroup => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map(header => (
                  <th key={header.id}>
                    {header.isPlaceholder ? null : flexRender(header.column.columnDef.header, header.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          {documents.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={table.getVisibleFlatColumns().length} className='text-center'>
                  Документы по объекту ещё не генерировались
                </td>
              </tr>
            </tbody>
          ) : (
            <tbody>
              {table.getRowModel().rows.map(row => (
                <tr key={row.id}>
                  {row.getVisibleCells().map(cell => (
                    <td key={cell.id}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          )}
        </table>
      </div>
      <TablePagination
        component={() => <TablePaginationComponent table={table} />}
        count={table.getFilteredRowModel().rows.length}
        rowsPerPage={table.getState().pagination.pageSize}
        page={table.getState().pagination.pageIndex}
        onPageChange={(_, page) => table.setPageIndex(page)}
      />
    </Card>
  )
}

export default DocumentHistoryTable
