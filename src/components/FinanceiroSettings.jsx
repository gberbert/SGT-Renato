import React from 'react';
import FinanceiroGLAccounts from './FinanceiroGLAccounts';
import FinanceiroFiscalYear from './FinanceiroFiscalYear';

export default function FinanceiroSettings() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <div>
        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--gray-12)' }}>💰 Configurações Financeiro</div>
        <div style={{ fontSize: 12, color: 'var(--gray-9)', marginTop: 2 }}>Cadastro de categorias e calendário fiscal para enriquecimento de dados carregados por planilha.</div>
      </div>
      <FinanceiroGLAccounts />
      <FinanceiroFiscalYear />
    </div>
  );
}
