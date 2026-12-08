import Link from 'next/link';
import {Filter,Check} from 'lucide-react';

export type FilterOptions = {
  name: string;
  label: string;
  value: string;
  defaultValue?: string;
  options: [string,string][];
};

export default function FilterMenu({href,filter,query={}}:{
  href:string;
  filter:FilterOptions;
  query?:Record<string,string>;
}) {
  const active=filter.value!==(filter.defaultValue??'');
  const selection=filter.options.find(([value])=>value===filter.value)?.[1];
  return <details className="filter-menu" key={filter.value}>
    <summary className="btn secondary filter-trigger" data-active={active}
      aria-label={`Filter by ${filter.label.toLowerCase()}${selection?': '+selection:''}`}
      title={`Filter by ${filter.label.toLowerCase()}`}>
      <Filter size={17} aria-hidden="true"/>
    </summary>
    <div className="filter-options">
      <span className="filter-label">{filter.label}</span>
      {filter.options.map(([value,label])=>{
        const params=new URLSearchParams(query);
        if(value!==(filter.defaultValue??'')) params.set(filter.name,value);
        const url=params.size?href+'?'+params.toString():href;
        return <Link key={value} href={url} aria-current={value===filter.value?'true':undefined}>
          {label}{value===filter.value&&<Check size={15} aria-hidden="true"/>}
        </Link>;
      })}
    </div>
  </details>;
}
