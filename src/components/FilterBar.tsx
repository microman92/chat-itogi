import type { ChangeEvent } from 'react';
import { formatChatTypeRu, formatInt, pluralize } from '../core/formatters';
import { NOMINATION_STYLE_LABELS } from '../core/nominations';
import { CARD_FORMAT_LIST } from '../export/formats';
import type {
  AnalysisFilters,
  CardFormatKey,
  ChatDescriptor,
  NominationStyle,
} from '../types/telegram';

interface FilterBarProps {
  chats: ChatDescriptor[];
  activeChat: ChatDescriptor;
  filters: AnalysisFilters;
  cardAspect: CardFormatKey;
  canShare: boolean;
  isExporting: boolean;
  largeFileWarning: boolean;
  sourceLabel: string;
  onChangeChat: (chatKey: string) => void;
  onChangeDateRange: (dateFrom: string, dateTo: string) => void;
  onToggleParticipant: (participantId: string) => void;
  onSelectAllParticipants: () => void;
  onToggleQuotes: (next: boolean) => void;
  onToggleAnonymize: (next: boolean) => void;
  onChangeNominationStyle: (style: NominationStyle) => void;
  onChangeAspect: (aspect: CardFormatKey) => void;
  onSharePosterPng: () => void;
}

function shiftMonthsBack(maxDateKey: string, monthsBack: number): string {
  const parts = maxDateKey.split('-');
  if (parts.length !== 3) {
    return maxDateKey;
  }
  const dt = new Date(
    Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])),
  );
  dt.setUTCMonth(dt.getUTCMonth() - monthsBack);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function FilterBar({
  chats,
  activeChat,
  filters,
  cardAspect,
  canShare,
  isExporting,
  largeFileWarning,
  sourceLabel,
  onChangeChat,
  onChangeDateRange,
  onToggleParticipant,
  onSelectAllParticipants,
  onToggleQuotes,
  onToggleAnonymize,
  onChangeNominationStyle,
  onChangeAspect,
  onSharePosterPng,
}: FilterBarProps) {
  const handleSelectChat = (event: ChangeEvent<HTMLSelectElement>) => {
    onChangeChat(event.target.value);
  };

  const applyYearPreset = (year: number) => {
    const start = `${year}-01-01`;
    const end = `${year}-12-31`;
    onChangeDateRange(
      start < activeChat.minDateKey ? activeChat.minDateKey : start,
      end > activeChat.maxDateKey ? activeChat.maxDateKey : end,
    );
  };

  const applyLast12Months = () => {
    const shifted = shiftMonthsBack(activeChat.maxDateKey, 12);
    onChangeDateRange(
      shifted < activeChat.minDateKey ? activeChat.minDateKey : shifted,
      activeChat.maxDateKey,
    );
  };

  const selectedSet = new Set(filters.selectedParticipantIds);
  const allSelected =
    selectedSet.size === activeChat.participants.length ||
    selectedSet.size === 0;

  return (
    <section
      id="filters"
      className="filter-panel"
      aria-label="Настройки среза и приватности"
    >
      <div className="filter-top-row">
        <div>
          <p className="filter-source-title">
            Источник: {sourceLabel}
            {largeFileWarning
              ? ' — крупный экспорт обработан локально в памяти'
              : ''}
          </p>
        </div>

        <div className="btn-row">
          {canShare && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              disabled={isExporting}
              onClick={onSharePosterPng}
            >
              Поделиться итоговой карточкой
            </button>
          )}
          <a href="#export" className="btn btn--secondary btn--sm">
            Перейти к скачиванию
          </a>
        </div>
      </div>

      <div className="filter-controls-grid">
        {chats.length > 1 && (
          <div className="field-group">
            <label htmlFor="chat-select" className="field-label">
              Чат из экспорта ({chats.length})
            </label>
            <select
              id="chat-select"
              className="select-input"
              value={filters.chatKey}
              onChange={handleSelectChat}
            >
              {chats.map((c) => (
                <option key={c.key} value={c.key}>
                  {filters.anonymizeNames
                    ? formatChatTypeRu(c.chatType)
                    : c.name}{' '}
                  ({formatInt(c.messageCount)}{' '}
                  {pluralize(
                    c.messageCount,
                    'сообщение',
                    'сообщения',
                    'сообщений',
                  )}
                  )
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="field-group">
          <span className="field-label">Период анализа</span>
          <div className="chips-wrap">
            <button
              type="button"
              className={
                filters.dateFrom === activeChat.minDateKey &&
                filters.dateTo === activeChat.maxDateKey
                  ? 'pill-toggle is-active'
                  : 'pill-toggle'
              }
              onClick={() =>
                onChangeDateRange(activeChat.minDateKey, activeChat.maxDateKey)
              }
            >
              Весь период
            </button>
            <button
              type="button"
              className="pill-toggle"
              onClick={applyLast12Months}
            >
              Последние 12 мес.
            </button>
            {activeChat.availableYears.slice(0, 4).map((year) => {
              const yStart = `${year}-01-01`;
              const yEnd = `${year}-12-31`;
              const expectedFrom =
                yStart < activeChat.minDateKey ? activeChat.minDateKey : yStart;
              const expectedTo =
                yEnd > activeChat.maxDateKey ? activeChat.maxDateKey : yEnd;
              const isYearActive =
                filters.dateFrom === expectedFrom &&
                filters.dateTo === expectedTo;

              return (
                <button
                  key={year}
                  type="button"
                  className={
                    isYearActive ? 'pill-toggle is-active' : 'pill-toggle'
                  }
                  onClick={() => applyYearPreset(year)}
                >
                  {year}
                </button>
              );
            })}
          </div>
          <div className="date-pair">
            <label className="sr-only" htmlFor="date-from">
              Дата начала
            </label>
            <input
              id="date-from"
              type="date"
              className="date-input"
              min={activeChat.minDateKey}
              max={filters.dateTo || activeChat.maxDateKey}
              value={filters.dateFrom}
              onChange={(e) =>
                onChangeDateRange(e.target.value, filters.dateTo)
              }
            />
            <label className="sr-only" htmlFor="date-to">
              Дата окончания
            </label>
            <input
              id="date-to"
              type="date"
              className="date-input"
              min={filters.dateFrom || activeChat.minDateKey}
              max={activeChat.maxDateKey}
              value={filters.dateTo}
              onChange={(e) =>
                onChangeDateRange(filters.dateFrom, e.target.value)
              }
            />
          </div>
        </div>

        <div className="field-group">
          <span className="field-label">
            Участники ({selectedSet.size} из {activeChat.participants.length})
          </span>
          <div className="chips-wrap">
            <button
              type="button"
              className={
                allSelected ? 'pill-toggle is-accent is-active' : 'pill-toggle'
              }
              onClick={onSelectAllParticipants}
            >
              Все
            </button>
            {activeChat.participants.slice(0, 14).map((p, idx) => {
              const isSelected = selectedSet.has(p.id);
              const label = filters.anonymizeNames
                ? `Участник ${idx + 1}`
                : p.name;
              return (
                <button
                  key={p.id}
                  type="button"
                  className={isSelected ? 'pill-toggle is-active' : 'pill-toggle'}
                  onClick={() => onToggleParticipant(p.id)}
                  aria-pressed={isSelected}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="settings-row">
        <div className="switch-group">
          <label className="m-switch">
            <input
              type="checkbox"
              className="m-switch-input"
              checked={filters.showQuotes}
              onChange={(e) => onToggleQuotes(e.target.checked)}
            />
            <span className="m-switch-track" aria-hidden="true">
              <span className="m-switch-thumb" />
            </span>
            <span>Показывать цитаты из сообщений</span>
          </label>

          <label className="m-switch">
            <input
              type="checkbox"
              className="m-switch-input"
              checked={filters.anonymizeNames}
              onChange={(e) => onToggleAnonymize(e.target.checked)}
            />
            <span className="m-switch-track" aria-hidden="true">
              <span className="m-switch-thumb" />
            </span>
            <span>Скрыть имена для шеринга</span>
          </label>

          <span className="switch-hint">
            В цитатах скрываются телефоны, email, карты, ссылки и @логины.
          </span>
        </div>

        <div className="aspect-switcher" role="group" aria-label="Режим и стиль номинаций">
          <span className="switch-hint">Режим чата:</span>
          {(['work', 'family', 'love', 'friends18'] as NominationStyle[]).map((styleKey) => {
            const isActive = (filters.nominationStyle ?? 'family') === styleKey;
            return (
              <button
                key={styleKey}
                type="button"
                className={isActive ? 'pill-toggle is-active' : 'pill-toggle'}
                aria-pressed={isActive}
                title={
                  styleKey === 'love'
                    ? 'Признания в любви, ласковые слова, сердечки, ритуалы и синхронность для любимых'
                    : undefined
                }
                onClick={() => onChangeNominationStyle(styleKey)}
              >
                {NOMINATION_STYLE_LABELS[styleKey]}
              </button>
            );
          })}
        </div>

        <div className="aspect-switcher" role="group" aria-label="Формат кадров">
          <span className="switch-hint">Формат:</span>
          {CARD_FORMAT_LIST.map((fmt) => (
            <button
              key={fmt.key}
              type="button"
              className={
                cardAspect === fmt.key ? 'pill-toggle is-active' : 'pill-toggle'
              }
              onClick={() => onChangeAspect(fmt.key)}
            >
              {fmt.key}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
