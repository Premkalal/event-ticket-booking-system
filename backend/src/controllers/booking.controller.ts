import { Request, Response } from 'express';
import { BookingService } from '../services/booking.service';
import {
  bookingIdParamSchema,
  myBookingsQuerySchema,
} from '../validation/booking.validation';
import { uuidParamSchema } from '../validation/event.validation';

/**
 * HTTP controller for booking endpoints.
 */
export class BookingController {
  constructor(private readonly bookingService: BookingService) {}

  book = async (req: Request, res: Response): Promise<void> => {
    const { id } = uuidParamSchema.parse(req.params);
    const booking = await this.bookingService.bookTickets(req.user!.id, id, req.body?.tickets);
    res.status(201).json({ booking });
  };

  myBookings = async (req: Request, res: Response): Promise<void> => {
    const { page, pageSize } = myBookingsQuerySchema.parse(req.query);
    const result = await this.bookingService.getMyBookings(req.user!.id, page, pageSize);
    res.status(200).json(result);
  };

  cancel = async (req: Request, res: Response): Promise<void> => {
    const { id } = bookingIdParamSchema.parse(req.params);
    const booking = await this.bookingService.cancelBooking(id, req.user!.id);
    res.status(200).json({ booking });
  };
}
