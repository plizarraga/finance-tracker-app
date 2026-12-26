/** Del más reciente al más viejo. Los del mismo día, por la hora en que se registraron: su `id` suele ser al azar. */
export const NEWEST_FIRST = "m.date DESC, m.created_at DESC, m.id DESC";
