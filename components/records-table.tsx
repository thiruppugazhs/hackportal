import Form from 'next/form';
import Link from 'next/link';
import {Search} from 'lucide-react';
import type {ReactNode} from 'react';
import {EmptyState} from './ui';
import FilterMenu,{type FilterOptions} from './filter-menu';

type RecordRow = {
  id: string;
  cells: ReactNode[];
  searchText?: string;
  filterValue?: string;
};

type RecordsTableProps = {
  label: string;
  columns: string[];
  records: RecordRow[];
  href?: string;
  search?: {value: string; placeholder: string};
  filter?: FilterOptions;
  scope?: {name: string; value: string};
  actions?: ReactNode;
  emptyMessage?: string;
};

export default function RecordsTable({
  label, columns, records, href, search, filter, scope, actions,
  emptyMessage = 'No records yet.',
}: RecordsTableProps) {
  const searchValue = search?.value.trim().toLowerCase();
  const isFiltered = Boolean(searchValue || filter?.value);
  const visible = records.filter(row =>
    (!searchValue || row.searchText?.toLowerCase().includes(searchValue)) &&
    (!filter?.value || row.filterValue === filter.value)
  );
  const clearHref = scope && href ? href + '?' + new URLSearchParams({[scope.name]: scope.value}) : href;

  return (
    <section className="records-panel" aria-label={label}>
      {(href || actions) && (
        <div className="records-toolbar">
          {href && (
            <Form key={[search?.value,filter?.value,scope?.value].join('|')} action={href}
              className="records-search" role="search" aria-label={label}>
              {scope && <input type="hidden" name={scope.name} value={scope.value}/>}
              {filter?.value && <input type="hidden" name={filter.name} value={filter.value}/>}
              {search && (
                <div className="records-search-field">
                  <input type="search" name="search" aria-label={'Search ' + label.toLowerCase()}
                    placeholder={search.placeholder} defaultValue={search.value}/>
                  <button type="submit" aria-label="Submit search" title="Search"><Search size={17} aria-hidden="true"/></button>
                </div>
              )}
              {filter && <FilterMenu href={href} filter={filter} query={{
                ...(search?.value?{search:search.value}:{}),
                ...(scope?{[scope.name]:scope.value}:{}),
              }}/>}
              {isFiltered && clearHref && <Link href={clearHref} className="records-action">Clear</Link>}
            </Form>
          )}
          {actions}
        </div>
      )}
      <div className="records-scroll" tabIndex={0} role="region" aria-label={label + ' table'}>
        <table aria-label={label}>
          <thead><tr>{columns.map(column => <th key={column} scope="col">{column}</th>)}</tr></thead>
          <tbody>
            {visible.length ? visible.map(row => (
              <tr key={row.id}>{row.cells.map((cell, index) => (
                index === 0 ? <th key={index} scope="row">{cell}</th> : <td key={index}>{cell}</td>
              ))}</tr>
            )) : (
              <tr><td colSpan={columns.length}><EmptyState>{isFiltered ? 'No matching records.' : emptyMessage}</EmptyState></td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
