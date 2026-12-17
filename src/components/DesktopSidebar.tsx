import React from 'react';
import {
  LayoutGrid,
  Map,
  BarChart3,
  List,
  PanelLeftOpen,
  PanelLeftClose,
} from 'lucide-react';
import { ModoVisualizacao } from './Header';

interface DesktopSidebarProps {
  modoVisualizacao: ModoVisualizacao;
  onSelectModo: (modo: ModoVisualizacao) => void;
  totalFiltrado: number;
  expanded: boolean;
  onToggleExpanded: () => void;
}

const ITENS_NAVEGACAO: {
  id: ModoVisualizacao;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'ambos', label: 'Geral', Icon: LayoutGrid },
  { id: 'mapa', label: 'Mapa', Icon: Map },
  { id: 'graficos', label: 'Indicadores', Icon: BarChart3 },
  { id: 'lista', label: 'Lista', Icon: List },
];

export const DesktopSidebar: React.FC<DesktopSidebarProps> = ({
  modoVisualizacao,
  onSelectModo,
  totalFiltrado,
  expanded,
  onToggleExpanded,
}) => {
  const totalFormatado = totalFiltrado.toLocaleString('pt-BR');

  return (
    <aside
      aria-label="Painel lateral de navegação"
      className={`hidden md:flex flex-col shrink-0 sticky top-16 h-[calc(100dvh-4rem)] z-[35] bg-white dark:bg-slate-950 border-r border-slate-200 dark:border-slate-800/80 transition-[width] duration-200 ease-out motion-reduce:transition-none ${
        expanded ? 'w-60' : 'w-16'
      }`}
    >
      {/* Topo do painel: rótulo (quando expandido) e botão de expandir/recolher */}
      <div
        className={`h-12 px-2.5 flex items-center border-b border-slate-200/80 dark:border-slate-800/70 ${
          expanded ? 'justify-between' : 'justify-center'
        }`}
      >
        {expanded && (
          <span className="pl-2 text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap truncate">
            Navegação
          </span>
        )}
        <button
          type="button"
          onClick={onToggleExpanded}
          aria-expanded={expanded}
          aria-label={expanded ? 'Recolher painel lateral' : 'Expandir painel lateral'}
          title={expanded ? 'Recolher painel lateral' : undefined}
          className="relative group w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-900 transition-colors duration-150 cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/70"
        >
          {expanded ? (
            <PanelLeftClose className="w-4 h-4" />
          ) : (
            <PanelLeftOpen className="w-4 h-4" />
          )}
          {!expanded && (
            <span
              role="tooltip"
              className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium whitespace-nowrap shadow-lg border border-slate-700/80 opacity-0 translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition-[opacity,transform] duration-150"
            >
              Expandir menu
            </span>
          )}
        </button>
      </div>

      {/* Itens de navegação equivalentes à barra mobile */}
      <nav aria-label="Navegação principal" className="flex-1 px-2 py-3 space-y-1">
        {ITENS_NAVEGACAO.map(({ id, label, Icon }) => {
          const ativo = modoVisualizacao === id;
          const isLista = id === 'lista';

          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectModo(id)}
              aria-current={ativo ? 'page' : undefined}
              aria-label={isLista ? `${label} (${totalFormatado})` : label}
              className={`relative group w-full h-11 rounded-lg border transition-colors duration-150 cursor-pointer flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/70 ${
                expanded ? 'px-3 gap-3 justify-start' : 'flex-col justify-center gap-0.5 px-1'
              } ${
                ativo
                  ? 'bg-slate-100 dark:bg-slate-900 border-slate-200/90 dark:border-slate-800 text-slate-900 dark:text-white font-semibold'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:bg-slate-100/75 dark:hover:bg-slate-900/60 hover:text-slate-900 dark:hover:text-slate-100 font-medium'
              }`}
            >
              <Icon
                className={`w-[18px] h-[18px] shrink-0 transition-colors ${
                  ativo
                    ? 'text-red-600 dark:text-red-400'
                    : 'text-slate-500 dark:text-slate-400 group-hover:text-slate-800 dark:group-hover:text-slate-200'
                }`}
              />

              {expanded ? (
                <>
                  <span className="text-[13px] whitespace-nowrap truncate">{label}</span>
                  {isLista && (
                    <span
                      className={`ml-auto text-xs font-mono tabular-nums whitespace-nowrap shrink-0 ${
                        ativo
                          ? 'text-slate-700 dark:text-slate-200 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {totalFormatado}
                    </span>
                  )}
                </>
              ) : (
                <>
                  {isLista && (
                    <span
                      className={`text-[10px] font-mono tabular-nums leading-none whitespace-nowrap ${
                        ativo
                          ? 'text-red-600 dark:text-red-400 font-semibold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {totalFormatado}
                    </span>
                  )}
                  <span
                    role="tooltip"
                    className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-2.5 px-2.5 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium whitespace-nowrap shadow-lg border border-slate-700/80 opacity-0 translate-x-0.5 group-hover:opacity-100 group-hover:translate-x-0 group-focus-visible:opacity-100 group-focus-visible:translate-x-0 transition-[opacity,transform] duration-150"
                  >
                    {label}
                    {isLista && (
                      <span className="text-slate-400 font-mono tabular-nums">
                        {' '}
                        · {totalFormatado}
                      </span>
                    )}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
};
