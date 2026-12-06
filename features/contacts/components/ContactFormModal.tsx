import React, { useId, useState } from 'react';
import { X } from 'lucide-react';
import { Contact, ProfessionKind } from '@/types';
import { BR_UFS } from '@/features/contacts/utils/leadFields';
import { DebugFillButton } from '@/components/debug/DebugFillButton';
import { fakeContact } from '@/lib/debug';
import { FocusTrap, useFocusReturn } from '@/lib/a11y';

interface ContactFormData {
  name: string;
  email: string;
  phone: string;
  role: string;
  companyName: string;
  professionKind: ProfessionKind | '';
  profession: string;
  crmNumber: string;
  crmUf: string;
}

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
      name: fake.name,
      email: fake.email,
      phone: fake.phone,
      role: fake.role,
      companyName: fake.companyName,
      professionKind: 'outro',
      profession: 'Dentista',
      crmNumber: '',
      crmUf: '',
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
        <div className="bg-white dark:bg-dark-card border border-slate-200 dark:border-white/10 rounded-2xl shadow-2xl w-full max-w-md animate-in zoom-in-95 duration-200">
          <div className="p-5 border-b border-slate-200 dark:border-white/10 flex justify-between items-center">
            <div className="flex items-center gap-2">
              <h2 id={headingId} className="text-lg font-bold text-slate-900 dark:text-white font-display">
                {editingContact ? 'Editar lead' : 'Novo lead'}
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
              placeholder="Ex: Ana Souza"
              value={formData.name}
              onChange={e => setFormData({ ...formData, name: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label htmlFor="contact-phone" className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Telefone <span aria-hidden="true">*</span>
              </label>
              <input
                id="contact-phone"
                required
                aria-required="true"
                type="tel"
                className="w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="+5511999999999"
                value={formData.phone}
                onChange={e => setFormData({ ...formData, phone: e.target.value })}
              />
            </div>
            <div>
              <label htmlFor="contact-email" className="block text-xs font-bold text-slate-500 uppercase mb-1">
                Email
              </label>
              <input
                id="contact-email"
                type="email"
                className="w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
                placeholder="nome@exemplo.com"
                value={formData.email}
                onChange={e => setFormData({ ...formData, email: e.target.value })}
              />
            </div>
          </div>
          <fieldset>
            <legend className="block text-xs font-bold text-slate-500 uppercase mb-1">
              Profissão <span aria-hidden="true">*</span>
            </legend>
            <div className="grid grid-cols-2 gap-2" role="radiogroup">
              {([['medico', 'Médico'], ['outro', 'Outra profissão']] as const).map(([value, label]) => (
                <label
                  key={value}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm cursor-pointer ${
                    formData.professionKind === value
                      ? 'border-primary-500 bg-primary-50 text-primary-700 dark:bg-primary-500/10 dark:text-primary-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="contact-profession-kind"
                    value={value}
                    required
                    className="sr-only"
                    checked={formData.professionKind === value}
                    onChange={() => setFormData({ ...formData, professionKind: value })}
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
          {formData.professionKind === 'medico' && (
            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2">
                <label htmlFor="contact-crm" className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  CRM <span aria-hidden="true">*</span>
                </label>
                <input
                  id="contact-crm"
                  required
                  aria-required="true"
                  inputMode="numeric"
                  className="w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
                  placeholder="Somente números"
                  value={formData.crmNumber}
                  onChange={e => setFormData({ ...formData, crmNumber: e.target.value })}
                />
              </div>
              <div>
                <label htmlFor="contact-crm-uf" className="block text-xs font-bold text-slate-500 uppercase mb-1">
                  UF <span aria-hidden="true">*</span>
                </label>
                <select
                  id="contact-crm-uf"
                  required
                  aria-required="true"
                  className="w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
                  value={formData.crmUf}
                  onChange={e => setFormData({ ...formData, crmUf: e.target.value })}
                >
                  <option value="">--</option>
                  {BR_UFS.map(uf => <option key={uf} value={uf}>{uf}</option>)}
                </select>
              </div>
              {editingContact?.crmValidatedAt && (
                <p className="col-span-3 -mt-2 text-[10px] text-slate-400">
                  CRM conferido pelo gestor. Alterar o número ou a UF desfaz a conferência.
                </p>
              )}
            </div>
          )}
          {formData.professionKind && (
            <div>
              <label htmlFor="contact-profession" className="block text-xs font-bold text-slate-500 uppercase mb-1">
                {formData.professionKind === 'medico' ? 'Especialidade' : <>Qual profissão <span aria-hidden="true">*</span></>}
              </label>
              <input
                id="contact-profession"
                required={formData.professionKind === 'outro'}
                aria-required={formData.professionKind === 'outro'}
                type="text"
                className="w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
                placeholder={formData.professionKind === 'medico' ? 'Ex: Dermatologia' : 'Ex: Dentista'}
                value={formData.profession}
                onChange={e => setFormData({ ...formData, profession: e.target.value })}
              />
            </div>
          )}
          <div>
            <label htmlFor="contact-role" className="block text-xs font-bold text-slate-500 uppercase mb-1">Cargo</label>
            <input
              id="contact-role"
              type="text"
              className="w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Ex: Diretor clínico"
              value={formData.role}
              onChange={e => setFormData({ ...formData, role: e.target.value })}
            />
          </div>
          <div>
            <label htmlFor="contact-company" className="block text-xs font-bold text-slate-500 uppercase mb-1">
              Empresa
            </label>
            <input
              id="contact-company"
              type="text"
              className="w-full bg-slate-50 dark:bg-black/20 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-2 text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-primary-500"
              placeholder="Nome da Empresa"
              value={formData.companyName}
              onChange={e => setFormData({ ...formData, companyName: e.target.value })}
            />
            <p className="text-[10px] text-slate-400 mt-1">
              {editingContact
                ? 'Edite para alterar a empresa. Deixe em branco para desvincular.'
                : 'Se a empresa já existir, o contato será vinculado a ela.'}
            </p>
          </div>

            <button
            type="submit"
              disabled={isSubmitting}
            className="w-full bg-primary-600 hover:bg-primary-500 text-white font-bold py-2.5 rounded-lg mt-2 shadow-lg shadow-primary-600/20 transition-all"
          >
            {isSubmitting ? 'Salvando...' : (editingContact ? 'Salvar Alterações' : 'Cadastrar lead')}
          </button>
        </form>
        </div>
      </div>
    </FocusTrap>
  );
};
