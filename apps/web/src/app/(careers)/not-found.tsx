import { NotFoundBody } from "../not-found";

// notFound() inside the careers site renders here, within the careers layout,
// so the header and footer aren't repeated.
export default function CareersNotFound() {
  return <NotFoundBody />;
}
