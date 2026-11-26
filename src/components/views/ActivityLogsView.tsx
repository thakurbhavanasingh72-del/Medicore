import React, { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import type { ActivityLog } from '../../shared/types';
import { apiRequest } from '../../lib/api';
import { useApp } from '../../context/AppContext';
import { PaginationBar, StatusLabel, TableSkeleton } from '../ui/Common';

const PAGE_SIZE = 12;

export const ActivityLogsView: React.FC = () => {
  const { pushToast } = useApp();
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  useEffect(() => {
    setLoading(true);
    apiRequest<{ logs: ActivityLog[] }>('/api/activity-logs')
      .then((res) => setLogs(res.logs))
      .catch((err) => pushToast('Unable to load audit logs', 'error', err.message))
      .finally(() => setLoading(false));
  }, [pushToast]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      const matchSearch =
        !q ||
        l.actorName.toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.entityId.toLowerCase().includes(q);
      const matchRole = roleFilter === 'ALL' || l.actorRole === roleFilter;
      return matchSearch && matchRole;
    });
  }, [logs, search, roleFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const paginated = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  if (loading) return <TableSkeleton rows={6} cols={5} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Search actor, action, entity..."
            className="w-full rounded-lg border border-slate-200 bg-white py-2 pr-3 pl-9 text-xs dark:border-slate-700 dark:bg-slate-900"
          />
        </div>
        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
        >
          <option value="ALL">All Roles</option>
          <option value="admin">Administrator</option>
          <option value="doctor">Doctor</option>
          <option value="receptionist">Receptionist</option>
          <option value="pharmacist">Pharmacist</option>
          <option value="patient">Patient</option>
        </select>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Timestamp</th>
                <th className="px-4 py-3 font-medium">Actor</th>
                <th className="px-4 py-3 font-medium">Action</th>
                <th className="px-4 py-3 font-medium">Entity</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {paginated.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500 tabular-nums">
                    {l.createdAt.slice(0, 19).replace('T', ' ')}
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-semibold">{l.actorName}</span>
                    <span className="ml-1.5 text-[11px] text-slate-400">({l.actorRole})</span>
                  </td>
                  <td className="px-4 py-3">
                    <StatusLabel label={l.action} tone="info" />
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px]">
                    {l.entityType} · {l.entityId}
                  </td>
                  <td className="px-4 py-3 text-slate-600 dark:text-slate-300">{l.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={page}
          totalPages={totalPages}
          totalItems={filtered.length}
          onPageChange={setPage}
        />
      </div>
    </div>
  );
};
