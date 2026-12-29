import type { ComponentProps } from 'react';
import { diaryToday } from '../../lib/date-mention';
import { DiaryAi } from './DiaryAi';
import {
  DiaryCalendar,
  DiaryHome,
  DiarySearch,
  DiaryYearGrid,
} from './DiaryApp';
import { DiaryChatBar, type QueuedDiaryMessage } from './DiaryChat';
import { DiaryDesk } from './DiaryDesk';

type Props = {
  workspaceId: string;
  pane: 'home' | 'calendar' | 'ai' | 'search';
  onPane: (pane: 'home' | 'calendar' | 'ai' | 'search') => void;
  hint: string | undefined;
  onHint: (question: string) => void;
  searchQuery: string;
  highlights: string[];
  onPin: (next: string[]) => void;
  days: string[];
  reviews: ComponentProps<typeof DiaryHome>['reviews'];
  wide: boolean;
  tick: number;
  queue: QueuedDiaryMessage[];
  focus: string;
  onFocus: (day: string) => void;
  onOpenDay: (day: string) => void;
  onOpenPage: (id: string) => void;
  onOpenYear: (year: number) => void;
  onSend: (
    text: string,
    files: File[],
    target: { day: unknown; workspaceId: string }
  ) => Promise<void>;
};

/** The diary's home screens, by tab: AI, search, calendar, and the log (desk on wide screens). */
export function DiaryPanes({
  workspaceId,
  pane,
  onPane,
  hint,
  onHint,
  searchQuery,
  highlights,
  onPin,
  days,
  reviews,
  wide,
  tick,
  queue,
  focus,
  onFocus,
  onOpenDay,
  onOpenPage,
  onOpenYear,
  onSend,
}: Props) {
  return pane === 'ai' ? (
    <DiaryAi
      key={hint ?? ''}
      workspaceId={workspaceId}
      greeting={hint}
      onOpenDay={(day) => {
        onPane('home');
        onOpenDay(day);
      }}
      onRecord={(text) => onSend(text, [], { day: diaryToday(), workspaceId })}
    />
  ) : pane === 'search' ? (
    <DiarySearch
      key={searchQuery}
      initialQuery={searchQuery}
      workspaceId={workspaceId}
      highlights={highlights}
      onPin={onPin}
      onOpenDay={(day) => {
        onPane('home');
        onOpenDay(day);
      }}
    />
  ) : pane === 'calendar' ? (
    <>
      <DiaryCalendar
        workspaceId={workspaceId}
        onOpenDay={(day) => onOpenDay(day)}
      />
      <DiaryYearGrid days={days} onPick={(day) => onOpenDay(day)} />
    </>
  ) : wide ? (
    <DiaryDesk
      workspaceId={workspaceId}
      days={days}
      refreshKey={tick}
      log={(toMonth) => (
        <DiaryHome
          key={tick}
          cardsOnly
          workspaceId={workspaceId}
          days={days}
          highlights={highlights}
          onOpenDay={(day) => onOpenDay(day)}
          onOpenPage={(id) => onOpenPage(id)}
          onCalendar={toMonth}
          onReply={(question) => {
            onHint(question);
            onPane('ai');
          }}
        />
      )}
      chat={
        <DiaryChatBar
          pending={queue.filter(
            (message) =>
              message.day === diaryToday() &&
              message.workspaceId === workspaceId
          )}
          onSend={(text, files) =>
            onSend(text, files, {
              day: diaryToday(),
              workspaceId,
            })
          }
        />
      }
      focus={focus}
      onFocus={onFocus}
      onOpenDay={(day) => onOpenDay(day)}
      stories={
        <DiaryHome
          storiesOnly
          workspaceId={workspaceId}
          days={days}
          highlights={highlights}
          onOpenDay={(day) => onOpenDay(day)}
          onOpenPage={(id) => onOpenPage(id)}
          reviews={reviews}
          onOpenYear={(year) => onOpenYear(year)}
        />
      }
    />
  ) : (
    <DiaryHome
      onCalendar={() => onPane('calendar')}
      onReply={(question) => {
        onHint(question);
        onPane('ai');
      }}
      workspaceId={workspaceId}
      days={days}
      highlights={highlights}
      onOpenDay={(day) => onOpenDay(day)}
      onOpenPage={(id) => onOpenPage(id)}
      reviews={reviews}
      onOpenYear={(year) => onOpenYear(year)}
    />
  );
}
