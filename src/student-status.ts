/** The first match wins. Zero can be `0` or `0.00`. A small debt can cost `0.00`, so read its hours. */
export function studentStatus(student: {
  isActive: boolean;
  balance: string;
  debtHours: string;
}) {
  if (!student.isActive)
    return { color: 'bg-white', label: 'El alumno está desactivado' };
  if (Number(student.debtHours) > 0)
    return { color: 'bg-red-500', label: 'El alumno debe horas' };
  if (Number(student.balance) === 0)
    return { color: 'bg-gray-500', label: 'El alumno no tiene horas' };
  return { color: 'bg-green-500', label: 'El alumno tiene horas sin usar' };
}
