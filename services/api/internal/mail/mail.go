// Package mail sends transactional emails (guardian consent and so on).
package mail

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"net/mail"
	"net/smtp"
	"net/url"
	"strings"
	"time"
)

type Mailer interface {
	Send(ctx context.Context, to, subject, body string) error
}

// New returns an SMTP mailer when smtpURL is set, otherwise one that prints emails to the log.
func New(smtpURL, from string) (Mailer, error) {
	if smtpURL == "" {
		return LogMailer{}, nil
	}
	u, err := url.Parse(smtpURL)
	if err != nil || u.Host == "" {
		return nil, fmt.Errorf("SMTP_URL must look like smtp://user:pass@host:587")
	}
	if _, err := mail.ParseAddress(from); err != nil {
		return nil, fmt.Errorf("EMAIL_FROM is not a valid address: %w", err)
	}
	pass, _ := u.User.Password()
	return SMTPMailer{addr: u.Host, user: u.User.Username(), pass: pass, from: from}, nil
}

// LogMailer is for local development: the email, including any links, appears in the API log.
type LogMailer struct{}

func (LogMailer) Send(_ context.Context, to, subject, body string) error {
	slog.Info("EMAIL (not sent, SMTP_URL is empty)", "to", to, "subject", subject, "body", body)
	return nil
}

type SMTPMailer struct{ addr, user, pass, from string }

func (m SMTPMailer) Send(ctx context.Context, to, subject, body string) error {
	if _, err := mail.ParseAddress(to); err != nil {
		return fmt.Errorf("bad recipient: %w", err)
	}
	fromAddr, _ := mail.ParseAddress(m.from)
	msg := strings.Join([]string{
		"From: " + m.from,
		"To: " + to,
		"Subject: " + mimeHeader(subject),
		"Date: " + time.Now().Format(time.RFC1123Z),
		"MIME-Version: 1.0",
		"Content-Type: text/plain; charset=UTF-8",
		"",
		body,
	}, "\r\n")

	host, _, _ := net.SplitHostPort(m.addr)
	var auth smtp.Auth
	if m.user != "" {
		auth = smtp.PlainAuth("", m.user, m.pass, host)
	}
	done := make(chan error, 1)
	go func() { done <- smtp.SendMail(m.addr, auth, fromAddr.Address, []string{to}, []byte(msg)) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		return ctx.Err()
	}
}

func mimeHeader(s string) string {
	for _, r := range s {
		if r > 127 {
			return "=?UTF-8?B?" + b64(s) + "?="
		}
	}
	return s
}
