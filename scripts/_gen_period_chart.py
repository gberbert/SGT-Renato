#!/usr/bin/env python3
"""Generates OperacaoTicketsByPeriodChart.jsx with Observabilidade-style chart + escopo totals."""
import os

PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)),
                    'src', 'components', 'operacao', 'OperacaoTicketsByPeriodChart.jsx')

JSX = """\
import React, { useMemo, useState } from 'react';
import { Box, Flex, Text } from '@radix-ui/themes';
import { BarChart2, X } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip as RTooltip, ResponsiveContainer, LabelList } from 'recharts';

const ESCOPOS_META=[
  {key:'PROBLEMAS',   label:'PROBLEMAS',   color:'#ff4d4f'},
  {key:'DEMANDA FAST',label:'DEMANDA FAST',color:'#ff9f43'},
  {key:'DEMANDA',     label:'DEMANDA',     color:'#3b82f6'},
  {key:'INCIDENTE',   label:'INCIDENTE',   color:'#2ecc71'},
  {key:'SOLICITACAO', label:'SOLICITACAO', color:'#00c2ff'},
];
const CT='#22d3ee',CC='#4ade80',CX='#f97316';
const GR=[{value:'day',label:'Dia'},{value:'week',label:'Semana'},
  {value:'month',label:'M\\u00eas'},{value:'quarter',label:'Trimestre'},
  {value:'semester',label:'Semestre'},{value:'year',label:'Ano'}];

function pd(v){if(!v)return null;if(typeof v==='object'&&typeof v.toDate==='function')return v.toDate();if(typeof v==='object'&&v._seconds!=null)return new Date(v._seconds*1000);const d=new Date(v);return isNaN(d)?null:d;}
function isoW(d){const j4=new Date(d.getFullYear(),0,4),s=new Date(j4);s.setDate(j4.getDate()-((j4.getDay()+6)%7));return Math.max(1,Math.min(Math.floor((d-s)/86400000/7)+1,53));}
function bk(date,g){const y=date.getFullYear(),m=date.getMonth(),dy=date.getDate();if(g==='day')return y+'-'+String(m+1).padStart(2,'0')+'-'+String(dy).padStart(2,'0');if(g==='week')return y+'-W'+String(isoW(date)).padStart(2,'0');if(g==='month')return y+'-'+String(m+1).padStart(2,'0');if(g==='quarter')return y+'-Q'+(Math.floor(m/3)+1);if(g==='semester')return y+'-S'+(m<6?1:2);return String(y);}
const MO=['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
function fl(k,g){if(!k)return k;if(g==='day'){const p=k.split('-');return p.length===3?p[2]+'/'+p[1]+'/'+p[0]:k;}if(g==='week')return k.replace('-W',' W');if(g==='month'){const p=k.split('-');return p.length===2?MO[+p[1]-1]+'/'+p[0]:k;}return k;}
function ns(s){return(s||'').toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'');}
function isCon(t){const s=ns(t.status);return s.includes('concluido')||s.includes('fechad')||s==='done'||s==='closed'||s.includes('resolvid');}
function isCan(t){return ns(t.status).includes('cancelad');}
function mkData(tix,g){const b={};for(const t of tix){const d=pd(t.createdAt);if(!d)continue;const k=bk(d,g);if(!b[k])b[k]={total:0,concluidos:0,cancelados:0};b[k].total++;if(isCon(t))b[k].concluidos++;if(isCan(t))b[k].cancelados++;}return Object.entries(b).sort(([a],[c])=>a.localeCompare(c)).map(([k,v])=>({key:k,label:fl(k,g),...v}));}
const fN=v=>Number(v||0).toLocaleString('pt-BR');

function Tip({active,payload,label}){
  if(!active||!payload?.length)return null;
  return(<div style={{background:'rgba(10,10,15,.95)',border:'1px solid rgba(255,255,255,.12)',borderRadius:8,padding:'8px 14px',fontSize:13}}>
    <div style={{color:'var(--gray-10)',marginBottom:6,fontWeight:600}}>{label}</div>
    {payload.map(p=>(<div key={p.dataKey} style={{color:p.fill,fontWeight:700,display:'flex',justifyContent:'space-between',gap:16,marginBottom:2}}><span>{p.name}</span><span>{fN(p.value)}</span></div>))}
  </div>);
}

function SBtn({label,active,color,onClick}){
  return(<button type="button" onClick={onClick} style={{textAlign:'left',padding:'6px 10px',borderRadius:8,cursor:'pointer',fontSize:12,border:active?'1px solid '+color:'1px solid transparent',background:active?color+'22':'transparent',color:active?color:'var(--gray-10)',fontWeight:active?700:400,transition:'all .12s'}}>{label}</button>);
}

export default function OperacaoTicketsByPeriodChart({filteredTickets=[],geralDateFrom,geralDateTo,onDrillDirect}){
  const[se,setSe]=useState([]);
  const[gr,setGr]=useState('month');
  const[rs,setRs]=useState(geralDateFrom||'2024-01-01');
  const[re,setRe]=useState(geralDateTo||'');
  React.useEffect(()=>{if(geralDateFrom)setRs(geralDateFrom);},[geralDateFrom]);
  React.useEffect(()=>{if(geralDateTo)setRe(geralDateTo);},[geralDateTo]);
  const toggle=key=>setSe(prev=>prev.includes(key)?prev.filter(k=>k!==key):[...prev,key]);
  const totals=useMemo(()=>{const c={};for(const t of filteredTickets){const k=String(t.escopo||'').toUpperCase();if(k)c[k]=(c[k]||0)+1;}return ESCOPOS_META.map(e=>({...e,count:c[e.key]||0})).filter(e=>e.count>0);},[filteredTickets]);
  const ctix=useMemo(()=>{if(!se.length)return[];return filteredTickets.filter(t=>{const k=String(t.escopo||'').toUpperCase();if(!se.includes(k))return false;const d=pd(t.createdAt);if(!d)return false;const iso=d.toISOString().slice(0,10);if(rs&&iso<rs)return false;if(re&&iso>re)return false;return true;});},[filteredTickets,se,rs,re]);
  const cdata=useMemo(()=>mkData(ctix,gr),[ctix,gr]);
  const selM=ESCOPOS_META.filter(e=>se.includes(e.key));
  const nd=ctix.filter(t=>!pd(t.createdAt)).length;
  if(!totals.length)return null;
  const IS={width:'100%',background:'var(--gray-3)',border:'1px solid var(--gray-6)',borderRadius:6,padding:'4px 8px',fontSize:12,color:'var(--gray-12)',outline:'none'};
  return(
    <Box mt="4">
      <Text size="1" weight="bold" color="gray" style={{textTransform:'uppercase',letterSpacing:'0.08em',display:'block',marginBottom:10}}>
        {'Totais por Escopo \\u2014 clique para distribui\\u00e7\\u00e3o temporal'}
        {se.length>1&&(<span style={{marginLeft:8,color:'var(--gray-8)',fontWeight:400,textTransform:'none',letterSpacing:'normal'}}>({se.length} escopos selecionados)</span>)}
      </Text>
      <Flex gap="3" wrap="wrap" mb="4">
        {totals.map(e=>{const sel=se.includes(e.key);return(
          <button key={e.key} type="button" onClick={()=>toggle(e.key)} style={{display:'flex',flexDirection:'column',alignItems:'flex-start',gap:4,padding:'12px 18px',borderRadius:12,minWidth:130,outline:'none',cursor:'pointer',border:sel?'2px solid '+e.color:'1px solid rgba(255,255,255,.08)',background:sel?e.color+'22':'rgba(255,255,255,.02)',transition:'all .15s'}}>
            <Flex align="center" gap="1"><BarChart2 size={13} color={e.color}/><Text size="1" style={{color:e.color,fontWeight:700,letterSpacing:'0.05em',textTransform:'uppercase'}}>{e.label}</Text></Flex>
            <Text size="6" weight="bold" style={{color:sel?e.color:'var(--gray-12)',lineHeight:1}}>{fN(e.count)}</Text>
            {sel&&<Text size="1" color="gray" style={{marginTop:2}}>selecionado</Text>}
          </button>);})}
      </Flex>
      {se.length>0&&(
        <Box style={{border:'1px solid rgba(255,255,255,.15)',borderRadius:16,background:'rgba(255,255,255,.02)',overflow:'hidden'}}>
          <Flex align="center" justify="between" wrap="wrap" gap="3" style={{padding:'12px 18px',borderBottom:'1px solid rgba(255,255,255,.06)',background:'rgba(255,255,255,.03)'}}>
            <Flex align="center" gap="2" wrap="wrap">
              {selM.map(sm=>(<Flex key={sm.key} align="center" gap="1"><div style={{width:8,height:8,borderRadius:'50%',background:sm.color}}/><Text size="2" weight="bold" style={{color:sm.color}}>{sm.label}</Text></Flex>))}
              <Text size="2" color="gray">{'\\u2014 '+fN(ctix.length)+' ticket(s) \\u00b7 por Data de Cria\\u00e7\\u00e3o'+(nd>0?' \\u00b7 '+nd+' sem data':'')}</Text>
            </Flex>
            <button type="button" onClick={()=>setSe([])} style={{background:'none',border:'none',cursor:'pointer',padding:4,color:'var(--gray-9)'}}><X size={16}/></button>
          </Flex>
          <div style={{display:'flex',minHeight:360}}>
            <div style={{width:180,flexShrink:0,padding:'16px 12px',borderRight:'1px solid rgba(255,255,255,.06)',display:'flex',flexDirection:'column',gap:20,overflowY:'auto'}}>
              <div>
                <Text size="1" weight="bold" color="gray" style={{textTransform:'uppercase',letterSpacing:'0.07em',display:'block',marginBottom:8}}>Agrupamento</Text>
                <div style={{display:'flex',flexDirection:'column',gap:3}}>{GR.map(g=>(<SBtn key={g.value} label={g.label} active={gr===g.value} color={CT} onClick={()=>setGr(g.value)}/>))}</div>
              </div>
              <div>
                <Text size="1" weight="bold" color="gray" style={{textTransform:'uppercase',letterSpacing:'0.07em',display:'block',marginBottom:8}}>{'Per\\u00edodo'}</Text>
                <div style={{display:'flex',flexDirection:'column',gap:6}}>
                  <div><Text size="1" color="gray" style={{display:'block',marginBottom:3}}>De</Text><input type="date" value={rs} onChange={e=>setRs(e.target.value)} style={IS}/></div>
                  <div><Text size="1" color="gray" style={{display:'block',marginBottom:3}}>{'At\\u00e9'}</Text><input type="date" value={re} onChange={e=>setRe(e.target.value)} style={IS}/></div>
                  {(rs||re)&&(<button type="button" onClick={()=>{setRs('');setRe('');}} style={{fontSize:11,padding:'3px 8px',background:'none',border:'1px solid rgba(255,255,255,.12)',borderRadius:6,cursor:'pointer',color:'var(--gray-9)',textAlign:'center'}}>{'\\u00d7 Limpar per\\u00edodo'}</button>)}
                </div>
              </div>
              <div>
                <Text size="1" weight="bold" color="gray" style={{textTransform:'uppercase',letterSpacing:'0.07em',display:'block',marginBottom:8}}>Legenda</Text>
                <div style={{display:'flex',flexDirection:'column',gap:5}}>
                  <Flex align="center" gap="2"><div style={{width:10,height:10,borderRadius:2,background:CT,flexShrink:0}}/><Text size="1" color="gray">Total</Text></Flex>
                  <Flex align="center" gap="2"><div style={{width:10,height:10,borderRadius:2,background:CC,flexShrink:0}}/><Text size="1" color="gray">{'Conclu\\u00eddos'}</Text></Flex>
                  <Flex align="center" gap="2"><div style={{width:10,height:10,borderRadius:2,background:CX,flexShrink:0}}/><Text size="1" color="gray">Cancelados</Text></Flex>
                </div>
              </div>
            </div>
            <div style={{flex:1,padding:'20px 16px',display:'flex',flexDirection:'column',justifyContent:'center'}}>
              {cdata.length===0?(
                <Flex direction="column" align="center" justify="center" style={{height:280,gap:8}}>
                  <BarChart2 size={36} color="var(--gray-6)"/>
                  <Text size="2" color="gray">Nenhum ticket com Data de {'\u0043'}ria{'\u00e7'}{'\u00e3'}o preenchida.</Text>
                </Flex>
              ):(
                <>
                  <Text size="1" color="gray" mb="2
