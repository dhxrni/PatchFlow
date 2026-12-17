import { useMemo, useState } from 'react';
import { Search, X } from 'lucide-react';
import type { TaskUser } from '../api/tasks';

interface SearchableUserSelectorProps {
  label: string;
  users: TaskUser[];
  selectedIds: string[];
  onChange: (ids: string[]) => void;
  singleSelect?: boolean;
  emptyLabel?: string;
  placeholder?: string;
}

function getDisplayName(user: TaskUser): string {
  if (user.name && user.name.trim()) return user.name.trim();
  const full = `${user.firstName || ''} ${user.lastName || ''}`.trim();
  if (full) return full;
  return user.username || 'Unnamed';
}

export default function SearchableUserSelector({
  label,
  users,
  selectedIds,
  onChange,
  singleSelect = false,
  emptyLabel = 'No users found.',
  placeholder = 'Search user...',
}: SearchableUserSelectorProps) {
  const [query, setQuery] = useState('');

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? users.filter((u) => {
          const name = getDisplayName(u).toLowerCase();
          const username = (u.username || '').toLowerCase();
          return name.includes(q) || username.includes(q);
        })
      : users;

    // Show already-selected users first when not actively searching, so selections stay visible
    if (!q) {
      return [...list].sort((a, b) => {
        const aId = a.id || a.userId || '';
        const bId = b.id || b.userId || '';
        const aSel = selectedIds.includes(aId) ? 0 : 1;
        const bSel = selectedIds.includes(bId) ? 0 : 1;
        if (aSel !== bSel) return aSel - bSel;
        return getDisplayName(a).localeCompare(getDisplayName(b));
      });
    }
    return list;
  }, [users, query, selectedIds]);

  const handleToggle = (id: string) => {
    if (!id) return;
    if (singleSelect) {
      onChange(selectedIds.includes(id) ? [] : [id]);
      return;
    }
    if (selectedIds.includes(id)) {
      onChange(selectedIds.filter((x) => x !== id));
    } else {
      onChange([...selectedIds, id]);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="block text-xs font-semibold text-gray-400 uppercase tracking-wider truncate">
          {label}
        </span>
        {selectedIds.length > 0 && (
          <span className="shrink-0 rounded-full bg-primary-500/20 border border-primary-500/30 px-2 py-0.5 text-[10px] font-semibold text-primary-300">
            {selectedIds.length}
          </span>
        )}
      </div>

      <div className="rounded-xl border border-gray-700 bg-gray-900 overflow-hidden">
        {/* Search header */}
        <div className="relative flex items-center border-b border-gray-800 bg-gray-950/60 px-2.5 py-1.5">
          <Search size={13} className="text-gray-500 shrink-0 mr-1.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            className="w-full bg-transparent text-xs text-white placeholder-gray-500 outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="text-gray-500 hover:text-gray-300 ml-1 shrink-0"
              title="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* User list */}
        <div className="max-h-36 overflow-y-auto p-1.5 space-y-0.5 scrollbar-thin scrollbar-thumb-gray-700 scrollbar-track-transparent">
          {filteredUsers.length === 0 ? (
            <div className="text-[11px] text-gray-500 p-2 text-center italic">
              {query.trim() ? `No match for "${query.trim()}"` : emptyLabel}
            </div>
          ) : (
            filteredUsers.map((user) => {
              const uid = user.id || user.userId || '';
              const isChecked = selectedIds.includes(uid);
              return (
                <label
                  key={uid}
                  className={`flex items-center gap-2 text-xs cursor-pointer hover:bg-gray-800/70 px-2 py-1.5 rounded-lg transition-colors ${
                    isChecked ? 'bg-primary-500/10 text-white' : 'text-gray-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => handleToggle(uid)}
                    className="rounded border-gray-700 bg-gray-850 text-primary-500 focus:ring-0 focus:ring-offset-0 w-3.5 h-3.5 cursor-pointer accent-primary-500 shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{getDisplayName(user)}</div>
                    {user.username && (
                      <div className="truncate text-[10px] text-gray-500">@{user.username}</div>
                    )}
                  </div>
                </label>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
