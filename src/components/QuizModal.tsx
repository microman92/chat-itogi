import { useEffect, useMemo, useState } from 'react';
import {
  generateQuiz,
  QUIZ_DIFFICULTY_LABELS,
  QUIZ_MODE_LABELS,
  type QuizDifficulty,
  type QuizMode,
} from '../core/quiz';
import type { AnalysisReport } from '../types/telegram';

interface QuizModalProps {
  isOpen: boolean;
  report: AnalysisReport;
  onClose: () => void;
}

export function QuizModal({ isOpen, report, onClose }: QuizModalProps) {
  const [mode, setMode] = useState<QuizMode>('mixed');
  const [level, setLevel] = useState<QuizDifficulty>('normal');
  const [seed, setSeed] = useState<number>(17);
  const [questionIndex, setQuestionIndex] = useState<number>(0);
  const [selectedOption, setSelectedOption] = useState<number | null>(null);
  const [score, setScore] = useState<number>(0);
  const [finished, setFinished] = useState<boolean>(false);

  const questions = useMemo(
    () => generateQuiz(report, { mode, level, count: 6, seed }),
    [report, mode, level, seed],
  );

  useEffect(() => {
    setQuestionIndex(0);
    setSelectedOption(null);
    setScore(0);
    setFinished(false);
  }, [mode, level, seed, report]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const currentQuestion = questions[questionIndex];

  const handleSelect = (optionIdx: number) => {
    if (selectedOption !== null || !currentQuestion) return;
    setSelectedOption(optionIdx);
    if (optionIdx === currentQuestion.correctIndex) {
      setScore((prev) => prev + 1);
    }
  };

  const handleNext = () => {
    if (questionIndex + 1 >= questions.length) {
      setFinished(true);
      return;
    }
    setQuestionIndex((prev) => prev + 1);
    setSelectedOption(null);
  };

  const handleRestart = () => {
    setSeed((prev) => prev + 13);
    setQuestionIndex(0);
    setSelectedOption(null);
    setScore(0);
    setFinished(false);
  };

  const progressValue =
    questions.length === 0
      ? 0
      : finished
        ? questions.length
        : questionIndex + (selectedOption !== null ? 1 : 0);

  const scoreComment =
    questions.length > 0 && score === questions.length
      ? 'Стопроцентное попадание — статистику этого чата знаете наизусть.'
      : questions.length > 0 && score >= Math.ceil(questions.length * 0.65)
        ? 'Отличная интуиция и знание ритма переписки.'
        : 'Хороший повод заглянуть в графики и переиграть с новым набором вопросов.';

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="quiz-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quiz-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="quiz-header">
          <div>
            <span className="eyebrow">Локальная викторина · {report.chatName}</span>
            <h2 id="quiz-dialog-title" className="quiz-title">
              Насколько хорошо вы помните этот чат?
            </h2>
          </div>
          <button
            type="button"
            className="btn btn--ghost btn--compact"
            aria-label="Закрыть викторину"
            onClick={onClose}
          >
            ✕
          </button>
        </header>

        <div className="quiz-controls">
          <div className="quiz-control-group">
            <span className="quiz-control-label">Тема</span>
            <div className="quiz-pills">
              {(Object.keys(QUIZ_MODE_LABELS) as QuizMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  className={`quiz-pill ${mode === m ? 'is-active' : ''}`}
                  onClick={() => setMode(m)}
                >
                  {QUIZ_MODE_LABELS[m]}
                </button>
              ))}
            </div>
          </div>

          <div className="quiz-control-group">
            <span className="quiz-control-label">Сложность</span>
            <div className="quiz-pills">
              {(Object.keys(QUIZ_DIFFICULTY_LABELS) as QuizDifficulty[]).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  className={`quiz-pill ${level === lvl ? 'is-active' : ''}`}
                  onClick={() => setLevel(lvl)}
                >
                  {QUIZ_DIFFICULTY_LABELS[lvl]}
                </button>
              ))}
            </div>
          </div>
        </div>

        {questions.length === 0 ? (
          <div className="quiz-empty">
            <p>
              В этом срезе пока недостаточно данных для вопросов. Попробуйте расширить
              период или выбрать «Всё подряд».
            </p>
          </div>
        ) : finished ? (
          <div className="quiz-result">
            <span className="quiz-score-badge">
              {score} из {questions.length}
            </span>
            <h3 className="quiz-result-title">Раунд завершён</h3>
            <p className="quiz-result-text">{scoreComment}</p>
            <div className="quiz-actions">
              <button
                type="button"
                className="btn btn--primary"
                onClick={handleRestart}
              >
                Новый раунд
              </button>
              <button type="button" className="btn btn--secondary" onClick={onClose}>
                Вернуться к отчёту
              </button>
            </div>
          </div>
        ) : currentQuestion ? (
          <div className="quiz-stage">
            <div className="quiz-progress-row">
              <span>
                Вопрос {questionIndex + 1} из {questions.length}
              </span>
              <span>Счёт: {score}</span>
            </div>
            <progress
              className="progress-bar quiz-progress"
              max={questions.length}
              value={progressValue}
            />

            <h3 className="quiz-question">{currentQuestion.prompt}</h3>

            {currentQuestion.quote && (
              <blockquote className="quiz-quote">«{currentQuestion.quote}»</blockquote>
            )}

            <div className="quiz-options">
              {currentQuestion.options.map((option, idx) => {
                let stateClass = '';
                if (selectedOption !== null) {
                  if (idx === currentQuestion.correctIndex) {
                    stateClass = 'is-correct';
                  } else if (idx === selectedOption) {
                    stateClass = 'is-wrong';
                  }
                }
                return (
                  <button
                    key={option}
                    type="button"
                    className={`quiz-option ${stateClass}`}
                    disabled={selectedOption !== null}
                    onClick={() => handleSelect(idx)}
                  >
                    {option}
                  </button>
                );
              })}
            </div>

            {selectedOption !== null && (
              <div className="quiz-feedback">
                <p>
                  <strong>
                    {selectedOption === currentQuestion.correctIndex
                      ? 'Верно!'
                      : 'Мимо.'}
                  </strong>{' '}
                  {currentQuestion.explanation}
                </p>
                <button
                  type="button"
                  className="btn btn--primary"
                  onClick={handleNext}
                >
                  {questionIndex + 1 >= questions.length
                    ? 'Показать итог'
                    : 'Следующий вопрос'}
                </button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
