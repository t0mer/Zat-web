import { Link } from 'react-router'
import { buttonVariants } from '../components/ui/button'
import { cn } from '../lib/utils'

export function NotFound() {
  return (
    <section className="flex flex-col items-start gap-4">
      <p className="text-secondary text-sm font-medium">404</p>
      <h1 className="text-3xl font-bold tracking-tight">Page not found</h1>
      <p className="text-muted-foreground">The page you are looking for does not exist.</p>
      <Link to="/" className={cn(buttonVariants({ variant: 'outline' }))}>
        Back to home
      </Link>
    </section>
  )
}
