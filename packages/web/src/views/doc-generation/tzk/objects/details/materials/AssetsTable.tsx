'use client'

// React Imports
import { useMemo, useState } from 'react'

// MUI Imports
import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Divider from '@mui/material/Divider'
import MenuItem from '@mui/material/MenuItem'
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
  getSortedRowModel,
  useReactTable
} from '@tanstack/react-table'
import type { ColumnDef, FilterFn } from '@tanstack/react-table'

// Type Imports
import type { MediaAsset } from '@/types/apps/tzkTypes'

// Component Imports
import CustomTextField from '@core/components/mui/TextField'
import TablePaginationComponent from '@components/TablePaginationComponent'
import AssetImage from '../../../shared/AssetImage'
import StatusChip from '../../../shared/StatusChip'
import { assetStatusMeta, formatBytes, mediaKindLabels, semanticTypeLabels } from '../../../shared/labels'

// Style Imports
import tableStyles from '@core/styles/table.module.css'

const fuzzyFilter: FilterFn<any> = (row, columnId, value, addMeta) => {
  const itemRank = rankItem(row.getValue(columnId), value)

  addMeta({ itemRank })

  return itemRank.passed
}

const columnHelper = createColumnHelper<MediaAsset>()

const AssetsTable = ({ assets }: { assets: MediaAsset[] }) => {
  // States
  const [globalFilter, setGlobalFilter] = useState('')

  const columns = useMemo<ColumnDef<MediaAsset, any>[]>(
    () => [
      columnHelper.display({
        id: 'preview',
        header: '',
        cell: ({ row }) =>
          row.original.mime.startsWith('image/') ? (
            <div className='flex items-center justify-center is-[38px] bs-[38px] rounded bg-actionHover overflow-hidden'>
              <AssetImage assetId={row.original.id} alt={row.original.originalName} className='is-full bs-full object-cover' />
            </div>
          ) : (
            <div className='flex items-center justify-center is-[38px] bs-[38px] rounded bg-actionHover'>
              <i className={row.original.mime.startsWith('video/') ? 'tabler-video' : 'tabler-file-description'} />
            </div>
          )
      }),
      columnHelper.accessor('originalName', {
        header: 'Файл',
        cell: ({ row }) => (
          <div className='flex flex-col'>
            <Typography className='font-medium' color='text.primary'>
              {row.original.originalName}
            </Typography>
            <Typography variant='body2'>{row.original.folderPath ?? '—'}</Typography>
          </div>
        )
      }),
      columnHelper.accessor('kind', {
        header: 'Тип',
        cell: ({ row }) => (
          <div className='flex flex-col'>
            <Typography color='text.primary'>{mediaKindLabels[row.original.kind] ?? row.original.kind}</Typography>
            {row.original.semanticType && (
              <Typography variant='body2'>
                {semanticTypeLabels[row.original.semanticType] ?? row.original.semanticType}
              </Typography>
            )}
          </div>
        )
      }),
      columnHelper.accessor('status', {
        header: 'Статус',
        cell: ({ row }) => (
          <div className='flex items-center gap-2'>
            <StatusChip meta={assetStatusMeta[row.original.status]} />
            {row.original.error && (
              <Tooltip title={row.original.error}>
                <i className='tabler-alert-circle text-error' />
              </Tooltip>
            )}
          </div>
        )
      }),
      columnHelper.accessor('bytes', {
        header: 'Размер',
        cell: ({ row }) => <Typography>{formatBytes(row.original.bytes)}</Typography>
      })
    ],
    []
  )

  const table = useReactTable({
    data: assets,
    columns,
    filterFns: { fuzzy: fuzzyFilter },
    state: { globalFilter },
    initialState: { pagination: { pageSize: 10 } },
    globalFilterFn: fuzzyFilter,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel()
  })

  return (
    <Card>
      <CardHeader title='Материалы объекта' subheader={`Всего файлов: ${assets.length}`} />
      <Divider />
      <div className='flex flex-wrap justify-between gap-4 p-6'>
        <CustomTextField
          value={globalFilter}
          onChange={e => setGlobalFilter(e.target.value)}
          placeholder='Поиск по имени файла'
          className='max-sm:is-full'
        />
        <CustomTextField
          select
          value={table.getState().pagination.pageSize}
          onChange={e => table.setPageSize(Number(e.target.value))}
          className='flex-auto is-[70px] max-sm:is-full'
        >
          <MenuItem value='10'>10</MenuItem>
          <MenuItem value='25'>25</MenuItem>
          <MenuItem value='50'>50</MenuItem>
        </CustomTextField>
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
          {assets.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={table.getVisibleFlatColumns().length} className='text-center'>
                  Материалы ещё не загружены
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

export default AssetsTable
