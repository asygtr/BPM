import { UserRole } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export const permissionDefinitions = [
  {
    key: "admin.access",
    label: "Yönetim merkezine erişim",
    description: "Rolün yönetim merkezi sekmelerine girebilmesini sağlar.",
  },
  {
    key: "users.manage",
    label: "Kullanıcı yönetimi",
    description: "Kullanıcı oluşturma, düzenleme, pasifleştirme ve şifre işlemleri.",
  },
  {
    key: "units.manage",
    label: "Departman yönetimi",
    description: "Departman kartları ve departman sorumlularını yönetme.",
  },
  {
    key: "workflows.manage",
    label: "Kategori ve akış yönetimi",
    description: "Talep kategorileri, onay adımları ve akış ayarlarını yönetme.",
  },
  {
    key: "operation-types.manage",
    label: "İşlem adımları yönetimi",
    description: "Kayıt üzerinde seçilecek işlem seçeneklerini yönetme.",
  },
  {
    key: "service-targets.manage",
    label: "Hizmet hedefleri yönetimi",
    description: "İlk müdahale ve tamamlama hedeflerini yönetme.",
  },
  {
    key: "reports.view",
    label: "Raporları görme",
    description: "Süreç raporları ve dışa aktarımlara erişim.",
  },
  {
    key: "app-settings.manage",
    label: "Uygulama ayarları",
    description: "Mail, global onaycı ve sistem tanımlarını yönetme.",
  },
] as const;

export type PermissionKey = (typeof permissionDefinitions)[number]["key"];

export const configurableRoles = [
  UserRole.USER,
  UserRole.MANAGER,
  UserRole.UNIT_MANAGER,
  UserRole.DIRECTOR,
  UserRole.ADMIN,
] as const;

const defaultRolePermissions: Record<UserRole, PermissionKey[]> = {
  [UserRole.USER]: ["reports.view"],
  [UserRole.MANAGER]: ["admin.access", "service-targets.manage", "reports.view"],
  [UserRole.UNIT_MANAGER]: [
    "admin.access",
    "users.manage",
    "units.manage",
    "workflows.manage",
    "operation-types.manage",
    "service-targets.manage",
    "reports.view",
  ],
  [UserRole.DIRECTOR]: ["admin.access", "service-targets.manage", "reports.view"],
  [UserRole.ADMIN]: permissionDefinitions.map((permission) => permission.key),
};

export function hasDefaultPermission(role: UserRole, permissionKey: PermissionKey) {
  return defaultRolePermissions[role]?.includes(permissionKey) ?? false;
}

export async function getRolePermissionMatrix() {
  const storedPermissions = await prisma.rolePermission.findMany();
  const storedMap = new Map(storedPermissions.map((permission) => [`${permission.role}:${permission.permissionKey}`, permission.enabled]));

  return configurableRoles.map((role) => ({
    role,
    permissions: permissionDefinitions.map((definition) => ({
      ...definition,
      enabled:
        role === UserRole.ADMIN
          ? true
          : storedMap.get(`${role}:${definition.key}`) ?? hasDefaultPermission(role, definition.key),
    })),
  }));
}

export async function roleHasPermission(role: UserRole, permissionKey: PermissionKey) {
  if (role === UserRole.ADMIN) {
    return true;
  }

  const storedPermission = await prisma.rolePermission.findUnique({
    where: {
      role_permissionKey: {
        role,
        permissionKey,
      },
    },
    select: {
      enabled: true,
    },
  });

  return storedPermission?.enabled ?? hasDefaultPermission(role, permissionKey);
}
