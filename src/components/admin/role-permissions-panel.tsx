"use client";

import { useActionState } from "react";
import { UserRole } from "@prisma/client";
import { saveRolePermissions, type AdminActionState } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";

type PermissionRow = {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
};

type RolePermissionGroup = {
  role: UserRole;
  permissions: PermissionRow[];
};

const roleLabels: Record<UserRole, string> = {
  USER: "Kullanıcı",
  MANAGER: "Müdür",
  UNIT_MANAGER: "Departman yöneticisi",
  DIRECTOR: "Direktör",
  ADMIN: "Sistem yöneticisi",
};

export function RolePermissionsPanel({
  matrix,
}: {
  matrix: RolePermissionGroup[];
}) {
  const [state, action] = useActionState<AdminActionState, FormData>(saveRolePermissions, {
    status: "idle",
  });
  const permissions = matrix[0]?.permissions ?? [];

  return (
    <form action={action} className="space-y-6">
      <section className="surface-1 rounded-[var(--radius-xl)] border p-5">
        <h2 className="text-lg font-semibold text-foreground">Rol yetkileri</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Yönetim merkezi sekmeleri ve kritik ayarlar için hangi rolün hangi alanı kullanacağını buradan belirleyin.
        </p>
      </section>

      <div className="panel-table">
        <table className="min-w-full">
          <thead className="panel-table-header">
            <tr>
              <th className="px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">Yetki</th>
              {matrix.map((group) => (
                <th key={group.role} className="px-4 py-3 text-center text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  {roleLabels[group.role]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {permissions.map((permission) => (
              <tr key={permission.key} className="panel-table-row border-t border-border/70">
                <td className="px-4 py-4 align-top">
                  <div className="text-sm font-medium text-foreground">{permission.label}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{permission.description}</div>
                </td>
                {matrix.map((group) => {
                  const rolePermission = group.permissions.find((item) => item.key === permission.key);
                  const isSystemAdmin = group.role === UserRole.ADMIN;

                  return (
                    <td key={`${group.role}:${permission.key}`} className="px-4 py-4 text-center align-top">
                      <input
                        type="checkbox"
                        name={`permission:${group.role}:${permission.key}`}
                        defaultChecked={rolePermission?.enabled ?? false}
                        disabled={isSystemAdmin}
                        className="h-4 w-4 rounded border-border text-primary"
                      />
                      {isSystemAdmin ? (
                        <input type="hidden" name={`permission:${group.role}:${permission.key}`} value="on" />
                      ) : null}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit">Yetkileri kaydet</Button>
        {state.status === "success" ? <span className="text-sm text-green-600">{state.message}</span> : null}
        {state.status === "error" ? <span className="text-sm text-red-600">{state.message}</span> : null}
      </div>
    </form>
  );
}
