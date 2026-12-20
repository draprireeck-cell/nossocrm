import React, { useId, useState } from 'react';
import { X } from 'lucide-react';
import { Contact } from '@/types';
import { DebugFillButton } from '@/components/debug/DebugFillButton';
import { fakeContact } from '@/lib/debug';
import { FocusTrap, useFocusReturn } from '@/lib/a11y';

import type { ContactFormState as ContactFormData } from '../hooks/useContactsController';

const INPUT_CLASS =
  'w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500';
const LABEL_CLASS = 'block text-xs font-bold text-slate-500 uppercase mb-1';

const UF_LIST = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

interface ContactFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  formData: ContactFormData;
  setFormData: (data: ContactFormData) => void;
  editingContact: Contact | null;
  createFakeContactsBatch?: (count: number) => Promise<void>;
  isSubmitting?: boolean;
}

/**
 * Componente React `ContactFormModal`.
 *
 * @param {ContactFormModalProps} {
  isOpen,
  onClose,
  onSubmit,
  formData,
  setFormData,
  editingContact,
} - Parâmetro `{
  isOpen,
  onClose,
  onSubmit,
  formData,
  setFormData,
  editingContact,
}`.
 * @returns {Element | null} Retorna um valor do tipo `Element | null`.
 */
export const ContactFormModal: React.FC<ContactFormModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  formData,
  setFormData,
  editingContact,
  createFakeContactsBatch,
  isSubmitting = false,
}) => {
  const headingId = useId();
  useFocusReturn({ enabled: isOpen });
  const [isCreatingBatch, setIsCreatingBatch] = useState(false);
  
  if (!isOpen) return null;

  const fillWithFakeData = () => {
    const fake = fakeContact();
    setFormData({
      ...formData,
      name: fake.name,
      email: fake.email,
      phone: fake.phone,
      role: fake.role,
      companyName: fake.companyName,
    });
  };

  return (
    <FocusTrap active={isOpen} onEscape={onClose}>
      <div 
        className="fixed inset-0 md:left-[var(--app-sidebar-width,0px)] z-[9999] flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        onClick={(e) => {
          // Close only when clicking the backdrop (outside the panel).
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div className="bg-white dark:bg-dark-card border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto animate-in zoom-in-95 duration-200">
          <div className="p-5 border-b border-slate-200 dark:border-white/10 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <h2 id={headingId} className="text-lg font-bold text-slate-900 dark:text-white font-display">
                {editingContact ? 'Editar Lead' : 'Novo Lead'}
              </h2>
              <DebugFillButton onClick={fillWithFakeData} />
              {createFakeContactsBatch && (
                <DebugFillButton
                  onClick={async () => {
                    setIsCreatingBatch(true);
                    try {
                      await createFakeContactsBatch(10);
                      onClose();
                    } finally {
                      setIsCreatingBatch(false);
                    }
                  }}
                  label={isCreatingBatch ? 'Criando...' : 'Fake x10'}
                  variant="secondary"
                  className="ml-1"
                  disabled={isCreatingBatch}
                />
              )}
            </div>
            <button
              onClick={onClose}
              aria-label="Fechar modal"
              className="text-slate-400 hover:text-slate-600 dark:hover:text-white focus-visible-ring rounded"
            >
              <X size={20} aria-hidden="true" />
            </button>
          </div>
        <form onSubmit={onSubmit} className="p-5 space-y-4">
          <div>
            <label htmlFor="contact-name" className="block text-xs font-bold text-slate-500 uppercase mb-1">
              Nome Completo <span aria-hidden="true">*</span>
            </label>
            <input
              id="contact-name"
              required
              aria-required="true"
              type="text"
              className="w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Ex: Ana Souza ou Empresa Exemplo Ltda."
              value={formData.name}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-specialty" className={LABEL_CLASS}>Segmento</label>
              <input
                id="contact-specialty"
                type="text"
                className={INPUT_CLASS}
                placeholder="Ex: Família, Professora, Indústria têxtil"
                value={formData.specialty}
                onChange={e => setFormData({ ...formData, specialty: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="contact-city" className={LABEL_CLASS}>Cidade</label>
              <input
                id="contact-city"
                type="text"
                className={INPUT_CLASS}
                placeholder="Ex: Brusque"
                value={formData.city}
                onChange={e => setFormData({ ...formData, city: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-phone" className={LABEL_CLASS}>Telefone</label>
              <input
                id="contact-phone"
                type="text"
                className={INPUT_CLASS}
                placeholder="+5547999999999"
                value={formData.phone}
                onChange={e => setFormData({ ...formData, phone: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="contact-whatsapp" className={LABEL_CLASS}>WhatsApp</label>
              <input
                id="contact-whatsapp"
                type="text"
                className={INPUT_CLASS}
                placeholder="+5547999999999"
                value={formData.whatsapp}
                onChange={e => setFormData({ ...formData, whatsapp: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-email" className={LABEL_CLASS}>E-mail</label>
              <input
                id="contact-email"
                type="email"
                className={INPUT_CLASS}
                placeholder="nome@email.com"
                value={formData.email}
                onChange={e => setFormData({ ...formData, email: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="contact-instagram" className={LABEL_CLASS}>Instagram</label>
              <input
                id="contact-instagram"
                type="text"
                className={INPUT_CLASS}
                placeholder="@perfil"
                value={formData.instagram}
                onChange={e => setFormData({ ...formData, instagram: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-website" className={LABEL_CLASS}>Site</label>
              <input
                id="contact-website"
                type="text"
                className={INPUT_CLASS}
                placeholder="https://"
                value={formData.website}
                onChange={e => setFormData({ ...formData, website: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="contact-source" className={LABEL_CLASS}>Origem / canal do 1º contato</label>
              <input
                id="contact-source"
                type="text"
                className={INPUT_CLASS}
                placeholder="Ex: indicação, evento, Instagram"
                value={formData.source}
                onChange={e => setFormData({ ...formData, source: e.target.value })}
              />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="contact-crm" className={LABEL_CLASS}>CPF/CNPJ <span className="normal-case font-normal">(opcional)</span></label>
              <input
                id="contact-crm"
                type="text"
                className={INPUT_CLASS}
                placeholder="Somente números"
                value={formData.crmNumber}
                onChange={e => setFormData({ ...formData, crmNumber: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="contact-crm-uf" className={LABEL_CLASS}>UF</label>
              <select
                id="contact-crm-uf"
                className={INPUT_CLASS}
                value={formData.crmUf}
                onChange={e => setFormData({ ...formData, crmUf: e.target.value })}
              >
                <option value="">—</option>
                {UF_LIST.map(uf => <option key={uf} value={uf}>{uf}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="contact-company" className={LABEL_CLASS}>
              Clínica / empresa
            </label>
            <input
              id="contact-company"
              type="text"
              className={INPUT_CLASS}
              placeholder="Nome da clínica ou empresa"
              value={formData.companyName}
              onChange={e => setFormData({ ...formData, companyName: e.target.value })}
            />
            <p className="text-[10px] text-slate-400 mt-1">
              {editingContact
                ? 'Edite para alterar a empresa. Deixe em branco para desvincular.'
                : 'Se a empresa já existir, o lead será vinculado a ela.'}
            </p>
          </div>
          <div>
            <label htmlFor="contact-notes" className={LABEL_CLASS}>Observações</label>
            <textarea
              id="contact-notes"
              rows={3}
              className={INPUT_CLASS}
              placeholder="Informações adicionais sobre o lead"
              value={formData.notes}
              onChange={e => setFormData({ ...formData, notes: e.target.value })}
            />
          </div>

            <button
            type="submit"
              disabled={isSubmitting}
            className="w-full bg-primary-600 hover:bg-primary-500 text-white font-bold py-2.5 rounded-lg mt-2 shadow-lg shadow-primary-600/20 transition-all"
          >
            {isSubmitting ? 'Salvando...' : (editingContact ? 'Salvar Alterações' : 'Cadastrar Lead')}
          </button>
        </form>
        </div>
      </div>
    </FocusTrap>
  );
};
