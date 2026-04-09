import { NextRequest, NextResponse } from 'next/server'
import { holidayDB } from '@/lib/db'

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url)
  const year = Number(searchParams.get('year') || new Date().getFullYear())
  const month = searchParams.get('month') ? Number(searchParams.get('month')) : undefined

  if (month) {
    return NextResponse.json(holidayDB.findByMonth(year, month))
  }
  return NextResponse.json(holidayDB.findByYear(year))
}
