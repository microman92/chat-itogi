import { useEffect, useMemo, useRef, useState } from 'react';
import { exportDashboardHtml } from './export/dashboard';
import { Viewer } from './Viewer';
import { FilterBar } from './components/FilterBar';
import { ProgressScreen } from './components/ProgressScreen';
import { UploadScreen } from './components/UploadScreen';
import { buildDemoExport } from './core/demoChat';
import { AppError, MAX_FILE_SIZE_BYTES } from './core/privacy';
import type {
  AnalysisFilters,
  AnalysisReport,
  AppErrorCode,
  ChatDescriptor,
} from './types/telegram';
import { AnalyzerClient } from './worker/analyzerClient';

type ScreenState = 'idle' | 'loading' | 'ready';

export function App() {
  const clientRef = useRef<AnalyzerClient | null>(null);
  if (!clientRef.current) {
    clientRef.current = new AnalyzerClient();
  }

  const [screen, setScreen] = useState<ScreenState>('idle');
  const [errorCode, setErrorCode] = useState<AppErrorCode | null>(null);

  const [progressPercent, setProgressPercent] = useState(0);
  const [progressDetail, setProgressDetail] = useState<string>();
  const [progressStage, setProgressStage] = useState('Готовимся к чтению…');
  const [loadingFileName, setLoadingFileName] = useState('');
  const [loadingFileSize, setLoadingFileSize] = useState<number | null>(null);

  const [chats, setChats] = useState<ChatDescriptor[]>([]);
  const [filters, setFilters] = useState<AnalysisFilters | null>(null);
  const [result, setResult] = useState<{ report: AnalysisReport; filters: AnalysisFilters } | null>(null);
  const [sourceLabel, setSourceLabel] = useState('');
  const [largeFileWarning, setLargeFileWarning] = useState(false);

  useEffect(() => {
    return () => {
      clientRef.current?.reset();
    };
  }, []);

  const activeChat = useMemo(() => {
    if (!filters || chats.length === 0) {
      return null;
    }
    return chats.find((c) => c.key === filters.chatKey) ?? chats[0] ?? null;
  }, [chats, filters]);

  const handleSelectFile = async (file: File) => {
    if (file.size === 0) {
      setErrorCode('EMPTY_FILE');
      setScreen('idle');
      return;
    }
    if (file.size > MAX_FILE_SIZE_BYTES) {
      setErrorCode('FILE_TOO_LARGE');
      setScreen('idle');
      return;
    }

    setErrorCode(null);
    setLoadingFileName(file.name);
    setLoadingFileSize(file.size);
    setProgressPercent(2);
    setProgressDetail(undefined);
    setProgressStage('Читаем файл с устройства…');
    setScreen('loading');

    try {
      const session = await clientRef.current!.loadFile(
        file,
        (percent, stage, detail) => {
          setProgressDetail(detail);
          setProgressPercent(percent);
          setProgressStage(stage);
        },
      );
      setChats(session.chats);
      setFilters(session.defaultFilters);
      setResult({ report: session.report, filters: session.defaultFilters });
      setSourceLabel(session.sourceLabel);
      setLargeFileWarning(session.largeFileWarning);
      setScreen('ready');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const code = err instanceof AppError ? err.code : 'WORKER_ERROR';
      setErrorCode(code);
      setScreen('idle');
    }
  };

  const handleLoadDemo = async () => {
    setErrorCode(null);
    setLoadingFileName('Демо-переписка (встроенная)');
    setLoadingFileSize(null);
    setProgressPercent(15);
    setProgressDetail(undefined);
    setProgressStage('Готовим демо-чат…');
    setScreen('loading');

    try {
      const demo = buildDemoExport();
      const session = await clientRef.current!.loadExport(
        demo,
        'Демо-чат',
        (percent, stage, detail) => {
          setProgressDetail(detail);
          setProgressPercent(percent);
          setProgressStage(stage);
        },
      );
      setChats(session.chats);
      setFilters(session.defaultFilters);
      setResult({ report: session.report, filters: session.defaultFilters });
      setSourceLabel(session.sourceLabel);
      setLargeFileWarning(false);
      setScreen('ready');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const code = err instanceof AppError ? err.code : 'WORKER_ERROR';
      setErrorCode(code);
      setScreen('idle');
    }
  };

  const handleLoadCoupleDemo = async () => {
    setErrorCode(null);
    setLoadingFileName('Демо-переписка любимых (встроенная)');
    setLoadingFileSize(null);
    setProgressPercent(15);
    setProgressDetail(undefined);
    setProgressStage('Готовим демо-чат для любимых…');
    setScreen('loading');

    try {
      const demo = buildDemoExport();
      const session = await clientRef.current!.loadExport(
        demo,
        'Демо-чат для любимых',
        (percent, stage, detail) => {
          setProgressDetail(detail);
          setProgressPercent(percent);
          setProgressStage(stage);
        },
        {
          initialChatName: 'Аня и Саша — любимые (демо)',
          initialStyle: 'love',
        },
      );
      setChats(session.chats);
      setFilters(session.defaultFilters);
      setResult({ report: session.report, filters: session.defaultFilters });
      setSourceLabel(session.sourceLabel);
      setLargeFileWarning(false);
      setScreen('ready');
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const code = err instanceof AppError ? err.code : 'WORKER_ERROR';
      setErrorCode(code);
      setScreen('idle');
    }
  };

  const applyFilters = async (nextFilters: AnalysisFilters) => {
    setFilters(nextFilters);
    try {
      const nextReport = await clientRef.current!.analyze(nextFilters);
      setResult({ report: nextReport, filters: nextFilters });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const code = err instanceof AppError ? err.code : 'WORKER_ERROR';
      setErrorCode(code);
    }
  };

  const handleChangeChat = (chatKey: string) => {
    if (!filters) {
      return;
    }
    const target = chats.find((c) => c.key === chatKey);
    if (!target) {
      return;
    }
    void applyFilters({
      chatKey: target.key,
      dateFrom: target.minDateKey,
      dateTo: target.maxDateKey,
      selectedParticipantIds: target.participants.map((p) => p.id),
      showQuotes: filters.showQuotes,
      anonymizeNames: filters.anonymizeNames,
      nominationStyle: filters.nominationStyle ?? 'family',
    });
  };

  const handleChangeDateRange = (dateFrom: string, dateTo: string) => {
    if (!filters) {
      return;
    }
    const normalizedFrom = dateFrom <= dateTo ? dateFrom : dateTo;
    const normalizedTo = dateFrom <= dateTo ? dateTo : dateFrom;
    void applyFilters({
      ...filters,
      dateFrom: normalizedFrom,
      dateTo: normalizedTo,
    });
  };

  const handleToggleParticipant = (participantId: string, notify: (text: string) => void) => {
    if (!filters) {
      return;
    }
    const exists = filters.selectedParticipantIds.includes(participantId);
    if (exists && filters.selectedParticipantIds.length === 1) {
      notify('Должен остаться хотя бы один участник');
      return;
    }
    const nextIds = exists
      ? filters.selectedParticipantIds.filter((id) => id !== participantId)
      : [...filters.selectedParticipantIds, participantId];
    void applyFilters({ ...filters, selectedParticipantIds: nextIds });
  };

  const handleSelectAllParticipants = () => {
    if (!filters || !activeChat) {
      return;
    }
    void applyFilters({
      ...filters,
      selectedParticipantIds: activeChat.participants.map((p) => p.id),
    });
  };

  const handleReset = () => {
    clientRef.current?.reset();
    setChats([]);
    setFilters(null);
    setResult(null);
    setSourceLabel('');
    setLargeFileWarning(false);
    setErrorCode(null);
    setScreen('idle');
  };

  const handleResetFiltersOnly = () => {
    if (!activeChat || !filters) {
      return;
    }
    void applyFilters({
      ...filters,
      dateFrom: activeChat.minDateKey,
      dateTo: activeChat.maxDateKey,
      selectedParticipantIds: activeChat.participants.map((p) => p.id),
    });
  };

  return (
    <Viewer
      report={screen === 'ready' && result ? result.report : null}
      onSaveSite={result?.filters === filters ? exportDashboardHtml : undefined}
      onReset={handleReset}
      onResetFilters={handleResetFiltersOnly}
      renderFilters={({ notify, ...controls }) => filters && activeChat && (
        <FilterBar
          {...controls}
          chats={chats}
          activeChat={activeChat}
          filters={filters}
          largeFileWarning={largeFileWarning}
          sourceLabel={sourceLabel}
          onChangeChat={handleChangeChat}
          onChangeDateRange={handleChangeDateRange}
          onToggleParticipant={(id) => handleToggleParticipant(id, notify)}
          onSelectAllParticipants={handleSelectAllParticipants}
          onToggleQuotes={(showQuotes) =>
            void applyFilters({ ...filters, showQuotes })
          }
          onToggleAnonymize={(anonymizeNames) =>
            void applyFilters({ ...filters, anonymizeNames })
          }
          onChangeNominationStyle={(nominationStyle) =>
            void applyFilters({ ...filters, nominationStyle })
          }
        />
      )}
    >
      {screen === 'idle' && (
        <UploadScreen
          errorCode={errorCode}
          onSelectFile={(f) => void handleSelectFile(f)}
          onLoadDemo={() => void handleLoadDemo()}
          onLoadCoupleDemo={() => void handleLoadCoupleDemo()}
          onDismissError={() => setErrorCode(null)}
        />
      )}

      {screen === 'loading' && (
        <ProgressScreen
          percent={progressPercent}
          stage={progressStage}
          detail={progressDetail}
          fileName={loadingFileName}
          fileSizeBytes={loadingFileSize}
          onCancel={handleReset}
        />
      )}
    </Viewer>
  );
}
export default App;
