'use client'

// React Imports
import { useMemo, useState } from 'react'

// Next Imports
import Link from 'next/link'
import { useParams } from 'next/navigation'

// MUI Imports
import Card from '@mui/material/Card'
import CardHeader from '@mui/material/CardHeader'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import MenuItem from '@mui/material/MenuItem'
import TablePagination from '@mui/material/TablePagination'
import Typography from '@mui/material/Typography'

// Third-party Imports
import classnames from 'classnames'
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
import type { Locale } from '@configs/i18n'
import type { Building, ObjectProgress } from '@/types/apps/tzkTypes'

// Component Imports
import CustomTextField from '@core/components/mui/TextField'
import TablePaginationComponent from '@components/TablePaginationComponent'
import StatusChip from '../../shared/StatusChip'
import { datasetStatusMeta, formatAddress } from '../../shared/labels'

// Util Imports
import { getLocalizedUrl } from '@/utils/i18n'

// Style Imports
import tableStyles from '@core/styles/table.module.css'

export type ObjectRow = {
  building: Building
  progress: ObjectProgress
}

const fuzzyFilter: FilterFn<any> = (row, columnId, value, addMeta) => {
  const itemRank = rankItem(row.getValue(columnId), value)

  addMeta({ itemRank })

  return itemRank.passed
}

const columnHelper = createColumnHelper<ObjectRow>()

/** Стадии складываются в одну цифру: инженеру важно «сколько готово из всего», а не разбивка. */
const jobTotals = (progress: ObjectProgress) =>
  progress.ingest.stages.reduce(
    (acc, stage) => ({
      done: acc.done + stage.completed,
      failed: acc.failed + stage.failed,
      total: acc.total + stage.queued + stage.running + stage.completed + stage.failed
    }),
    { done: 0, failed: 0, total: 0 }
  )

const ObjectListTable = ({ rows }: { rows: ObjectRow[] }) => {
  // States
  const [globalFilter, setGlobalFilter] = useState('')

  // Hooks
  const { lang: locale } = useParams()

  const columns = useMemo<ColumnDef<ObjectRow, any>[]>(
    () => [
      columnHelper.accessor(row => formatAddress(row.building.address), {
        id: 'address',
        header: 'Объект',
        cell: ({ row }) => (
          <div className='flex flex-col'>
            <Typography
              component={Link}
              href={getLocalizedUrl(`/doc-generation/tzk/${row.original.building.id}`, locale as Locale)}
              className='font-medium hover:text-primary'
              color='text.primary'
            >
              {formatAddress(row.original.building.address)}
            </Typography>
            <Typography variant='body2'>{row.original.building.cadastralNumber}</Typography>
          </div>
        )
      }),
      columnHelper.accessor(row => row.building.buildingType, {
        id: 'type',
        header: 'Тип',
        cell: ({ row }) => (
          <div className='flex flex-col'>
            <Typography color='text.primary'>{row.original.building.buildingType}</Typography>
            <Typography variant='body2'>{`${row.original.building.yearBuilt} г., ${row.original.building.floors} эт.`}</Typography>
          </div>
        )
      }),
      columnHelper.accessor(row => row.progress.assets, {
        id: 'assets',
        header: 'Материалы',
        cell: ({ row }) => <Typography color='text.primary'>{row.original.progress.assets}</Typography>
      }),
      columnHelper.accessor(row => jobTotals(row.progress).done, {
        id: 'ingest',
        header: 'Обработка',
        cell: ({ row }) => {
          const totals = jobTotals(row.original.progress)

          if (totals.total === 0) {
            return <Typography variant='body2'>не запускалась</Typography>
          }

          return (
            <div className='flex items-center gap-2'>
              <Typography color='text.primary'>{`${totals.done} / ${totals.total}`}</Typography>
              {totals.failed > 0 && <StatusChip meta={{ label: `${totals.failed} с ошибкой`, color: 'error' }} />}
            </div>
          )
        }
      }),
      columnHelper.accessor(row => row.progress.dataset?.version ?? 0, {
        id: 'dataset',
        header: 'Датасет',
        cell: ({ row }) => {
          const dataset = row.original.progress.dataset

          if (!dataset) {
            return <Typography variant='body2'>не собран</Typography>
          }

          return (
            <div className='flex items-center gap-2'>
              <Typography color='text.primary'>{`v${dataset.version}`}</Typography>
              <StatusChip meta={datasetStatusMeta[dataset.status]} />
            </div>
          )
        }
      }),
      columnHelper.display({
        id: 'actions',
        header: 'Действия',
        cell: ({ row }) => (
          <Button
            variant='tonal'
            size='small'
            component={Link}
            href={getLocalizedUrl(`/doc-generation/tzk/${row.original.building.id}`, locale as Locale)}
          >
            Открыть
          </Button>
        )
      })
    ],
    [locale]
  )

  const table = useReactTable({
    data: rows,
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
      <CardHeader title='Объекты' subheader='Здания, по которым готовится техническое заключение' />
      <Divider />
      <div className='flex flex-wrap justify-between gap-4 p-6'>
        <CustomTextField
          value={globalFilter}
          onChange={e => setGlobalFilter(e.target.value)}
          placeholder='Поиск по адресу'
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
                    {header.isPlaceholder ? null : (
                      <div
                        className={classnames({
                          'flex items-center': header.column.getIsSorted(),
                          'cursor-pointer select-none': header.column.getCanSort()
                        })}
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {{
                          asc: <i className='tabler-chevron-up text-xl' />,
                          desc: <i className='tabler-chevron-down text-xl' />
                        }[header.column.getIsSorted() as 'asc' | 'desc'] ?? null}
                      </div>
                    )}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          {table.getFilteredRowModel().rows.length === 0 ? (
            <tbody>
              <tr>
                <td colSpan={table.getVisibleFlatColumns().length} className='text-center'>
                  Объектов нет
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

export default ObjectListTable
